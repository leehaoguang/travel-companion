export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      expenses: {
        Row: {
          amount: number
          amount_trip: number
          category: string
          created_at: string
          created_by: string
          currency: string
          description: string
          fx_rate: number
          id: string
          paid_by: string
          spent_on: string
          split_between: string[]
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          amount_trip: number
          category?: string
          created_at?: string
          created_by?: string
          currency: string
          description: string
          fx_rate?: number
          id?: string
          paid_by: string
          spent_on?: string
          split_between: string[]
          trip_id: string
        }
        Update: {
          amount?: number
          amount_trip?: number
          category?: string
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          fx_rate?: number
          id?: string
          paid_by?: string
          spent_on?: string
          split_between?: string[]
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      heartbeat: {
        Row: {
          beat_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          beat_at?: string
          id?: number
        }
        Update: {
          beat_at?: string
          id?: number
        }
        Relationships: []
      }
      place_votes: {
        Row: {
          place_id: string
          trip_id: string
          updated_at: string
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          place_id: string
          trip_id: string
          updated_at?: string
          user_id?: string
          value: number
        }
        Update: {
          place_id?: string
          trip_id?: string
          updated_at?: string
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "place_votes_place_id_fkey"
            columns: ["place_id"]
            isOneToOne: false
            referencedRelation: "places"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "place_votes_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "place_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      places: {
        Row: {
          category: string | null
          coords_source: string | null
          duration_minutes: number | null
          est_cost: number | null
          for_whom: string[]
          id: string
          location: unknown
          name: string
          notes: string | null
          optional: boolean
          osm_id: string | null
          position: number
          start_time: string | null
          trip_day_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          coords_source?: string | null
          duration_minutes?: number | null
          est_cost?: number | null
          for_whom?: string[]
          id?: string
          location?: unknown
          name: string
          notes?: string | null
          optional?: boolean
          osm_id?: string | null
          position?: number
          start_time?: string | null
          trip_day_id: string
        }
        Update: {
          category?: string | null
          coords_source?: string | null
          duration_minutes?: number | null
          est_cost?: number | null
          for_whom?: string[]
          id?: string
          location?: unknown
          name?: string
          notes?: string | null
          optional?: boolean
          osm_id?: string | null
          position?: number
          start_time?: string | null
          trip_day_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "places_trip_day_id_fkey"
            columns: ["trip_day_id"]
            isOneToOne: false
            referencedRelation: "trip_days"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          home_currency: string
          id: string
          memory_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_currency?: string
          id: string
          memory_enabled?: boolean
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_currency?: string
          id?: string
          memory_enabled?: boolean
        }
        Relationships: []
      }
      travel_memories: {
        Row: {
          created_at: string
          dismissed: boolean
          embedding: string | null
          id: string
          kind: string
          source: string
          text: string
          trip_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed?: boolean
          embedding?: string | null
          id?: string
          kind: string
          source: string
          text: string
          trip_id?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          dismissed?: boolean
          embedding?: string | null
          id?: string
          kind?: string
          source?: string
          text?: string
          trip_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_memories_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_memories_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_copies: {
        Row: {
          copied_at: string
          slug: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          copied_at?: string
          slug: string
          user_id?: string
        }
        Update: {
          copied_at?: string
          slug?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_copies_slug_fkey"
            columns: ["slug"]
            isOneToOne: false
            referencedRelation: "trip_shares"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "trip_copies_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_days: {
        Row: {
          date: string | null
          day_number: number
          id: string
          summary: string | null
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          date?: string | null
          day_number: number
          id?: string
          summary?: string | null
          trip_id: string
        }
        Update: {
          date?: string | null
          day_number?: number
          id?: string
          summary?: string | null
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_days_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          revoked: boolean
          token: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          expires_at?: string
          revoked?: boolean
          token?: string
          trip_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          revoked?: boolean
          token?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_invites_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_journals: {
        Row: {
          content: NonNullable<Json>
          trip_id: string
          updated_at: string
          written_by: string
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          trip_id: string
          updated_at?: string
          written_by?: string
        }
        Update: {
          content?: NonNullable<Json>
          trip_id?: string
          updated_at?: string
          written_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_journals_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_journals_written_by_fkey"
            columns: ["written_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_members: {
        Row: {
          joined_at: string
          role: string
          trip_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          role?: string
          trip_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: string
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_members_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_photos: {
        Row: {
          caption: string | null
          created_at: string
          day: number | null
          height: number | null
          id: string
          lat: number | null
          lng: number | null
          path: string
          place_name: string | null
          taken_at: string | null
          trip_id: string
          user_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          day?: number | null
          height?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          path: string
          place_name?: string | null
          taken_at?: string | null
          trip_id: string
          user_id?: string
          width?: number | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          day?: number | null
          height?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          path?: string
          place_name?: string | null
          taken_at?: string | null
          trip_id?: string
          user_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trip_photos_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_photos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_preferences: {
        Row: {
          daily_budget: number | null
          dealbreakers: string[]
          interests: NonNullable<Json>
          pace: string
          trip_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          daily_budget?: number | null
          dealbreakers?: string[]
          interests?: NonNullable<Json>
          pace?: string
          trip_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          daily_budget?: number | null
          dealbreakers?: string[]
          interests?: NonNullable<Json>
          pace?: string
          trip_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_preferences_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_proposals: {
        Row: {
          created_at: string
          created_by: string
          fairness_after: number | null
          fairness_before: number | null
          id: string
          instruction: string | null
          itinerary: NonNullable<Json>
          status: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          fairness_after?: number | null
          fairness_before?: number | null
          id?: string
          instruction?: string | null
          itinerary: NonNullable<Json>
          status?: string
          trip_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          fairness_after?: number | null
          fairness_before?: number | null
          id?: string
          instruction?: string | null
          itinerary?: NonNullable<Json>
          status?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_proposals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_proposals_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_shares: {
        Row: {
          days: number
          destination: string | null
          journal: Json | null
          published_at: string
          slug: string
          snapshot: NonNullable<Json>
          title: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          days: number
          destination?: string | null
          journal?: Json | null
          published_at?: string
          slug: string
          snapshot: NonNullable<Json>
          title: string
          trip_id: string
        }
        Update: {
          days?: number
          destination?: string | null
          journal?: Json | null
          published_at?: string
          slug?: string
          snapshot?: NonNullable<Json>
          title?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_shares_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "trips"
            referencedColumns: ["id"]
          },
        ]
      }
      trips: {
        Row: {
          budget_amount: number | null
          budget_currency: string | null
          created_at: string
          destination: string | null
          embedding: string | null
          end_date: string | null
          id: string
          owner_id: string
          preferences: NonNullable<Json>
          start_date: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          budget_amount?: number | null
          budget_currency?: string | null
          created_at?: string
          destination?: string | null
          embedding?: string | null
          end_date?: string | null
          id?: string
          owner_id?: string
          preferences?: NonNullable<Json>
          start_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          budget_amount?: number | null
          budget_currency?: string | null
          created_at?: string
          destination?: string | null
          embedding?: string | null
          end_date?: string | null
          id?: string
          owner_id?: string
          preferences?: NonNullable<Json>
          start_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trips_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      all_trip_members: {
        Args: { p_trip: string; p_users: string[] }
        Returns: boolean
      }
      apply_proposal: { Args: { p_id: string }; Returns: string }
      copy_count: { Args: { p_slug: string }; Returns: number }
      get_trip: { Args: { trip_id: string }; Returns: Json }
      heartbeat: { Args: Record<PropertyKey, never>; Returns: string }
      invite_preview: { Args: { p_token: string }; Returns: Json }
      is_trip_member: { Args: { p_trip: string }; Returns: boolean }
      is_trip_owner: { Args: { p_trip: string }; Returns: boolean }
      join_trip: { Args: { p_token: string }; Returns: string }
      list_public_trips: {
        Args: { p_limit?: number; p_query?: string }
        Returns: {
          copies: number
          days: number
          destination: string
          published_at: string
          slug: string
          title: string
        }[]
      }
      match_memories: {
        Args: { match_count?: number; query_embedding: string }
        Returns: {
          id: string
          kind: string
          similarity: number
          source: string
          text: string
        }[]
      }
      save_trip: { Args: { itinerary: Json }; Returns: string }
      search_trips: {
        Args: { match_count?: number; query_embedding: string }
        Returns: {
          id: string
          similarity: number
        }[]
      }
      set_trip_embedding: {
        Args: { p_embedding: string; p_trip: string }
        Returns: undefined
      }
      shares_a_trip_with: { Args: { p_user: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
