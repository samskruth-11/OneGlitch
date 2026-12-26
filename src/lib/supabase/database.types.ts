export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      categories: {
        Row: {
          id: string;
          name: NonNullable<Json>;
          shop_id: string;
          slug: string;
          sort: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          name: NonNullable<Json>;
          shop_id: string;
          slug: string;
          sort?: number;
        };
        Update: {
          id?: string;
          name?: NonNullable<Json>;
          shop_id?: string;
          slug?: string;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "categories_shop_id_fkey";
            columns: ["shop_id"];
            isOneToOne: false;
            referencedRelation: "shops";
            referencedColumns: ["id"];
          },
        ];
      };
      deliveries: {
        Row: {
          address: string;
          order_id: string;
          shop_id: string;
          status: Database["public"]["Enums"]["delivery_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address: string;
          order_id: string;
          shop_id: string;
          status?: Database["public"]["Enums"]["delivery_status"];
          updated_at?: string;
        };
        Update: {
          address?: string;
          order_id?: string;
          shop_id?: string;
          status?: Database["public"]["Enums"]["delivery_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "deliveries_order_id_shop_id_fkey";
            columns: ["order_id", "shop_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id", "shop_id"];
          },
        ];
      };
      email_outbox: {
        Row: {
          attempts: number;
          claim_id: string | null;
          claimed_until: string | null;
          created_at: string;
          id: string;
          kind: string;
          last_error: string | null;
          next_attempt_at: string;
          order_id: string;
          payload: Json | null;
          resend_id: string | null;
          sent_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          claim_id?: string | null;
          claimed_until?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          last_error?: string | null;
          next_attempt_at?: string;
          order_id: string;
          payload?: Json | null;
          resend_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          attempts?: number;
          claim_id?: string | null;
          claimed_until?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          last_error?: string | null;
          next_attempt_at?: string;
          order_id?: string;
          payload?: Json | null;
          resend_id?: string | null;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_outbox_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      email_sender_state: {
        Row: {
          blocked_by: string | null;
          blocked_until: string | null;
          id: boolean;
        };
        ComputedFields: never;
        Insert: {
          blocked_by?: string | null;
          blocked_until?: string | null;
          id?: boolean;
        };
        Update: {
          blocked_by?: string | null;
          blocked_until?: string | null;
          id?: boolean;
        };
        Relationships: [];
      };
      ops_notice_state: {
        Row: {
          id: boolean;
          last_claimed_at: string | null;
          last_sent_on: string | null;
          send_to: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: boolean;
          last_claimed_at?: string | null;
          last_sent_on?: string | null;
          send_to?: string | null;
        };
        Update: {
          id?: boolean;
          last_claimed_at?: string | null;
          last_sent_on?: string | null;
          send_to?: string | null;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          product_id: string | null;
          product_name: NonNullable<Json>;
          qty: number;
          unit_price_paise: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          order_id: string;
          product_id?: string | null;
          product_name: NonNullable<Json>;
          qty: number;
          unit_price_paise: number;
        };
        Update: {
          id?: string;
          order_id?: string;
          product_id?: string | null;
          product_name?: NonNullable<Json>;
          qty?: number;
          unit_price_paise?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          cart_key: string;
          checkout_key: string;
          closed_at: string | null;
          created_at: string;
          customer_email: string | null;
          customer_name: string;
          customer_phone: string;
          id: string;
          paid_at: string | null;
          shop_id: string;
          total_paise: number;
          view_token: string;
        };
        ComputedFields: never;
        Insert: {
          cart_key: string;
          checkout_key: string;
          closed_at?: string | null;
          created_at?: string;
          customer_email?: string | null;
          customer_name: string;
          customer_phone: string;
          id?: string;
          paid_at?: string | null;
          shop_id: string;
          total_paise: number;
          view_token?: string;
        };
        Update: {
          cart_key?: string;
          checkout_key?: string;
          closed_at?: string | null;
          created_at?: string;
          customer_email?: string | null;
          customer_name?: string;
          customer_phone?: string;
          id?: string;
          paid_at?: string | null;
          shop_id?: string;
          total_paise?: number;
          view_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_shop_id_fkey";
            columns: ["shop_id"];
            isOneToOne: false;
            referencedRelation: "shops";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_windows: {
        Row: {
          id: string;
          open_until: string;
          opened_at: string;
          order_id: string;
          released_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          open_until: string;
          opened_at?: string;
          order_id: string;
          released_at?: string | null;
        };
        Update: {
          id?: string;
          open_until?: string;
          opened_at?: string;
          order_id?: string;
          released_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_windows_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_paise: number;
          capture_minutes: number | null;
          created_at: string;
          id: string;
          order_id: string;
          paid_at: string | null;
          razorpay_order_id: string;
          razorpay_payment_id: string | null;
          receipt_sent_at: string | null;
          refund_reason: string | null;
          refunded_at: string | null;
          status: Database["public"]["Enums"]["payment_status"];
        };
        ComputedFields: never;
        Insert: {
          amount_paise: number;
          capture_minutes?: number | null;
          created_at?: string;
          id?: string;
          order_id: string;
          paid_at?: string | null;
          razorpay_order_id: string;
          razorpay_payment_id?: string | null;
          receipt_sent_at?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
        };
        Update: {
          amount_paise?: number;
          capture_minutes?: number | null;
          created_at?: string;
          id?: string;
          order_id?: string;
          paid_at?: string | null;
          razorpay_order_id?: string;
          razorpay_payment_id?: string | null;
          receipt_sent_at?: string | null;
          refund_reason?: string | null;
          refunded_at?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          category_id: string | null;
          created_at: string;
          description: NonNullable<Json>;
          id: string;
          image_path: string | null;
          in_stock: boolean;
          name: NonNullable<Json>;
          price_paise: number;
          shop_id: string;
          slug: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          created_at?: string;
          description?: NonNullable<Json>;
          id?: string;
          image_path?: string | null;
          in_stock?: boolean;
          name: NonNullable<Json>;
          price_paise: number;
          shop_id: string;
          slug: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string | null;
          created_at?: string;
          description?: NonNullable<Json>;
          id?: string;
          image_path?: string | null;
          in_stock?: boolean;
          name?: NonNullable<Json>;
          price_paise?: number;
          shop_id?: string;
          slug?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_shop_id_fkey";
            columns: ["category_id", "shop_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "shop_id"];
          },
          {
            foreignKeyName: "products_shop_id_fkey";
            columns: ["shop_id"];
            isOneToOne: false;
            referencedRelation: "shops";
            referencedColumns: ["id"];
          },
        ];
      };
      shop_members: {
        Row: {
          created_at: string;
          role: Database["public"]["Enums"]["shop_role"];
          shop_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role?: Database["public"]["Enums"]["shop_role"];
          shop_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          role?: Database["public"]["Enums"]["shop_role"];
          shop_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shop_members_shop_id_fkey";
            columns: ["shop_id"];
            isOneToOne: false;
            referencedRelation: "shops";
            referencedColumns: ["id"];
          },
        ];
      };
      shops: {
        Row: {
          city: string;
          created_at: string;
          id: string;
          name: string;
          slug: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          created_at?: string;
          id?: string;
          name: string;
          slug: string;
        };
        Update: {
          city?: string;
          created_at?: string;
          id?: string;
          name?: string;
          slug?: string;
        };
        Relationships: [];
      };
      unmatched_payment_events: {
        Row: {
          amount_paise: number | null;
          event_id: string;
          event_type: string;
          expected_paise: number | null;
          payment_id: string | null;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          reason: string;
          received_at: string;
          reviewed_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          amount_paise?: number | null;
          event_id: string;
          event_type: string;
          expected_paise?: number | null;
          payment_id?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          reason: string;
          received_at?: string;
          reviewed_at?: string | null;
        };
        Update: {
          amount_paise?: number | null;
          event_id?: string;
          event_type?: string;
          expected_paise?: number | null;
          payment_id?: string | null;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          reason?: string;
          received_at?: string;
          reviewed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "unmatched_payment_events_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "webhook_events";
            referencedColumns: ["event_id"];
          },
          {
            foreignKeyName: "unmatched_payment_events_payment_id_fkey";
            columns: ["payment_id"];
            isOneToOne: false;
            referencedRelation: "payments";
            referencedColumns: ["id"];
          },
        ];
      };
      webhook_events: {
        Row: {
          event_id: string;
          received_at: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          received_at?: string;
          type: string;
        };
        Update: {
          event_id?: string;
          received_at?: string;
          type?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      allow_checkout: {
        Args: { client_ip: string; customer_phone: string };
        Returns: boolean;
      };
      allow_sign_in: {
        Args: { client_ip: string; email: string };
        Returns: boolean;
      };
      allowed_delivery_moves: {
        Args: { from_status: Database["public"]["Enums"]["delivery_status"] };
        Returns: Database["public"]["Enums"]["delivery_status"][];
      };
      checkout_flight: { Args: { order_id: string }; Returns: string };
      claim_emails: {
        Args: {
          for_razorpay_order?: string;
          max_count?: number;
          only_kind?: string;
        };
        Returns: {
          attempts: number;
          claim_id: string;
          id: string;
          kind: string;
          payload: Json;
        }[];
      };
      claim_ops_notice: {
        Args: Record<PropertyKey, never>;
        Returns: {
          failed_emails: number;
          failed_jobs: number;
          notice_date: string;
          send_to: string;
          unreviewed_payments: number;
        }[];
      };
      close_checkout: { Args: { order_id: string }; Returns: boolean };
      close_payment_window: { Args: { window_id: string }; Returns: boolean };
      email_outbox_token_ok: { Args: { candidate: string }; Returns: boolean };
      email_payload: {
        Args: { kind: string; order_id: string };
        Returns: Json;
      };
      finish_email: {
        Args: {
          claim: string;
          error_code?: string;
          outbox_id: string;
          outcome: string;
          sent_id?: string;
        };
        Returns: string;
      };
      finish_ops_notice: { Args: { notice_date: string }; Returns: undefined };
      has_english_name: { Args: { names: Json }; Returns: boolean };
      open_payment_window: {
        Args: { order_id: string; seconds: number };
        Returns: string;
      };
      ops_notice_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          failed_emails: number;
          failed_jobs: number;
          unreviewed_payments: number;
        }[];
      };
      ops_notice_due: { Args: Record<PropertyKey, never>; Returns: boolean };
      order_status: { Args: { view_token: string }; Returns: Json };
      order_topic: { Args: { view_token: string }; Returns: string };
      place_order: {
        Args: {
          cart_key: string;
          customer_email: string;
          customer_name: string;
          customer_phone: string;
          delivery_address: string;
          lines: Json;
          shop_slug: string;
          skip_order_ids?: string[];
        };
        Returns: {
          capture_minutes: number;
          order_id: string;
          outcome: string;
          own_cart: boolean;
          razorpay_order_id: string;
          same_phone: boolean;
          total_paise: number;
          view_token: string;
        }[];
      };
      queue_email: {
        Args: { kind: string; order_id: string };
        Returns: undefined;
      };
      record_razorpay_event: {
        Args: {
          amount_paise: number;
          captured_at?: string;
          event_id: string;
          event_type: string;
          razorpay_order_id: string;
          razorpay_payment_id: string;
        };
        Returns: string;
      };
      run_daily_cleanup: { Args: Record<PropertyKey, never>; Returns: number };
      shop_topic: { Args: { shop_id: string }; Returns: string };
    };
    Enums: {
      delivery_status:
        | "placed"
        | "confirmed"
        | "packed"
        | "out_for_delivery"
        | "delivered"
        | "cancelled";
      payment_status: "created" | "paid" | "failed";
      shop_role: "owner" | "staff";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      delivery_status: [
        "placed",
        "confirmed",
        "packed",
        "out_for_delivery",
        "delivered",
        "cancelled",
      ],
      payment_status: ["created", "paid", "failed"],
      shop_role: ["owner", "staff"],
    },
  },
} as const;
