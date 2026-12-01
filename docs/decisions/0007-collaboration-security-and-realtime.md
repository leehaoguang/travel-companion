# 0007 · Collaboration: membership in the database, live updates over private channels

**Context.** Phase 2 lets several people share one trip: read it, vote, add expenses. Mistakes here leak other people's travel plans and money, so access control can't live only in app code.

**Decision.**

- **Membership table** `trip_members (trip_id, user_id, role)`. A trigger makes every trip's owner a member automatically. Roles stay simple: `owner` (edits the itinerary, invites, removes people) and `editor` (reads, votes, adds expenses).
- **Invites are random UUID tokens** in `trip_invites`, valid 14 days, revocable, visible only to the owner. Joining goes through `join_trip(token)` (`SECURITY DEFINER`) so a non-member can become a member without being able to read the table. `invite_preview(token)` reveals only title, destination and inviter, so the join page works before sign-in.
- **Every table has RLS.** Policies call small `SECURITY DEFINER` helpers (`is_trip_member`, `is_trip_owner`, `shares_a_trip_with`, `all_trip_members`) to avoid recursive policies. Expenses check that the payer _and_ everyone in the split are members.
- **Realtime:** `place_votes`, `expenses` and `trip_members` are in the `supabase_realtime` publication with `REPLICA IDENTITY FULL` (so deletes carry the old row). Presence uses a **private** channel `trip:<id>`, protected by RLS policies on `realtime.messages` that call `is_trip_member`.
- **Money:** expenses store the original amount and currency _and_ the converted trip-currency amount plus the rate (Frankfurter/ECB), so later rate changes never rewrite history. Settle-up is computed on the client from the converted amounts, in cents.
- **Receipts:** Gemini vision with a structured-output schema; the user always confirms; the image is never stored.

**Verification.** `supabase/tests/collaboration_rls.sql` runs 14 checks across owner, friend and stranger inside a rolled-back transaction. UI flows are tested against a test-only `/preview/trip` route (404 in production).

**Consequences.** Itinerary edits remain owner-only for now. Letting editors re-plan with the AI would need conflict handling (e.g. versioned itineraries or CRDTs), which is a candidate for a later phase. Realtime on the Supabase free tier allows 200 concurrent connections, plenty at this stage.
