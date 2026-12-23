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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      api_cache: {
        Row: {
          cache_key: string
          created_at: string
          expires_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          created_at?: string
          expires_at: string
          value: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          created_at?: string
          expires_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      api_call_logs: {
        Row: {
          created_at: string
          duration_ms: number | null
          endpoint: string
          error_msg: string | null
          id: string
          success: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          endpoint: string
          error_msg?: string | null
          id?: string
          success: boolean
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          endpoint?: string
          error_msg?: string | null
          id?: string
          success?: boolean
        }
        Relationships: []
      }
      api_usage_daily: {
        Row: {
          calls: number
          updated_at: string
          usage_date: string
          usage_key: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          updated_at?: string
          usage_date: string
          usage_key: string
        }
        Update: {
          calls?: number
          updated_at?: string
          usage_date?: string
          usage_key?: string
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          created_at: string
          id: string
          product_id: string
          quantity: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          quantity?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          parent_id?: string | null
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          slug?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      coupang_products: {
        Row: {
          buy_count: number | null
          category: string
          category_l1: string
          category_l2: string | null
          conversion_rate: number | null
          conversion_source: string | null
          coupang_url: string
          crawled_at: string
          created_at: string
          estimated_monthly_revenue: number | null
          estimated_monthly_sales: number | null
          id: string
          image_url: string | null
          is_excluded_brand: boolean
          item_name: string | null
          main_keyword: string | null
          price: number
          product_name: string
          rating: number | null
          review_count: number
          sub_keyword1: string | null
          sub_keyword2: string | null
          updated_at: string
          view_count: number
        }
        ComputedFields: never
        Insert: {
          buy_count?: number | null
          category: string
          category_l1: string
          category_l2?: string | null
          conversion_rate?: number | null
          conversion_source?: string | null
          coupang_url: string
          crawled_at?: string
          created_at?: string
          estimated_monthly_revenue?: number | null
          estimated_monthly_sales?: number | null
          id?: string
          image_url?: string | null
          is_excluded_brand?: boolean
          item_name?: string | null
          main_keyword?: string | null
          price: number
          product_name: string
          rating?: number | null
          review_count?: number
          sub_keyword1?: string | null
          sub_keyword2?: string | null
          updated_at?: string
          view_count?: number
        }
        Update: {
          buy_count?: number | null
          category?: string
          category_l1?: string
          category_l2?: string | null
          conversion_rate?: number | null
          conversion_source?: string | null
          coupang_url?: string
          crawled_at?: string
          created_at?: string
          estimated_monthly_revenue?: number | null
          estimated_monthly_sales?: number | null
          id?: string
          image_url?: string | null
          is_excluded_brand?: boolean
          item_name?: string | null
          main_keyword?: string | null
          price?: number
          product_name?: string
          rating?: number | null
          review_count?: number
          sub_keyword1?: string | null
          sub_keyword2?: string | null
          updated_at?: string
          view_count?: number
        }
        Relationships: []
      }
      coupang_user_costs: {
        Row: {
          coupang_product_id: string
          id: string
          import_cost: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          coupang_product_id: string
          id?: string
          import_cost: number
          updated_at?: string
          user_id: string
        }
        Update: {
          coupang_product_id?: string
          id?: string
          import_cost?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coupang_user_costs_coupang_product_id_fkey"
            columns: ["coupang_product_id"]
            isOneToOne: false
            referencedRelation: "coupang_products"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_chat_conversations: {
        Row: {
          admin_reason: string | null
          admin_seen_at: string | null
          ai_enabled: boolean
          ai_paused_until: string | null
          created_at: string
          id: string
          last_message: string | null
          last_message_at: string | null
          last_sender: string | null
          message_count: number
          needs_admin: boolean
          needs_admin_at: string | null
          status: string
          unread_admin: number
          unread_user: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_reason?: string | null
          admin_seen_at?: string | null
          ai_enabled?: boolean
          ai_paused_until?: string | null
          created_at?: string
          id?: string
          last_message?: string | null
          last_message_at?: string | null
          last_sender?: string | null
          message_count?: number
          needs_admin?: boolean
          needs_admin_at?: string | null
          status?: string
          unread_admin?: number
          unread_user?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_reason?: string | null
          admin_seen_at?: string | null
          ai_enabled?: boolean
          ai_paused_until?: string | null
          created_at?: string
          id?: string
          last_message?: string | null
          last_message_at?: string | null
          last_sender?: string | null
          message_count?: number
          needs_admin?: boolean
          needs_admin_at?: string | null
          status?: string
          unread_admin?: number
          unread_user?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cs_chat_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender: string
          sender_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender: string
          sender_id?: string | null
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender?: string
          sender_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cs_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "cs_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_faqs: {
        Row: {
          answer: string
          category: string
          created_at: string | null
          id: string
          is_published: boolean
          question: string
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          answer: string
          category?: string
          created_at?: string | null
          id?: string
          is_published?: boolean
          question: string
          sort_order?: number | null
        }
        Update: {
          answer?: string
          category?: string
          created_at?: string | null
          id?: string
          is_published?: boolean
          question?: string
          sort_order?: number | null
        }
        Relationships: []
      }
      cs_inquiries: {
        Row: {
          admin_replied_at: string | null
          admin_reply: string | null
          category: string
          content: string
          created_at: string | null
          id: string
          order_id: string | null
          status: string
          title: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_replied_at?: string | null
          admin_reply?: string | null
          category: string
          content: string
          created_at?: string | null
          id?: string
          order_id?: string | null
          status?: string
          title: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          admin_replied_at?: string | null
          admin_reply?: string | null
          category?: string
          content?: string
          created_at?: string | null
          id?: string
          order_id?: string | null
          status?: string
          title?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_inquiries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "sourcing_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      cs_returns: {
        Row: {
          admin_note: string | null
          created_at: string | null
          detail: string
          id: string
          order_id: string
          reason: string
          refund_amount: number | null
          return_type: string
          status: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string | null
          detail: string
          id?: string
          order_id: string
          reason: string
          refund_amount?: number | null
          return_type: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string | null
          detail?: string
          id?: string
          order_id?: string
          reason?: string
          refund_amount?: number | null
          return_type?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cs_returns_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "sourcing_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          fetched_at: string
          from_currency: string
          id: string
          rate: number
          to_currency: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          from_currency: string
          id?: string
          rate: number
          to_currency: string
        }
        Update: {
          fetched_at?: string
          from_currency?: string
          id?: string
          rate?: number
          to_currency?: string
        }
        Relationships: []
      }
      intl_shipping_rates: {
        Row: {
          fee_krw: number
          id: number
          max_weight_kg: number
          method: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          fee_krw: number
          id?: never
          max_weight_kg: number
          method: string
          updated_at?: string
        }
        Update: {
          fee_krw?: number
          id?: never
          max_weight_kg?: number
          method?: string
          updated_at?: string
        }
        Relationships: []
      }
      notices: {
        Row: {
          content: string
          created_at: string
          id: string
          is_pinned: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          title: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          order_id: string
          price: number
          product_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          order_id: string
          price: number
          product_id: string
          quantity?: number
        }
        Update: {
          id?: string
          order_id?: string
          price?: number
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          created_at: string
          id: string
          order_number: string
          payment_key: string | null
          payment_method: string | null
          shipping_address: Json | null
          status: string
          total_amount: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_number: string
          payment_key?: string | null
          payment_method?: string | null
          shipping_address?: Json | null
          status?: string
          total_amount?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          order_number?: string
          payment_key?: string | null
          payment_method?: string | null
          shipping_address?: Json | null
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      partner_terms: {
        Row: {
          b2b_note: string | null
          id: number
          kr_inbound_note: string | null
          kr_release_base_fee: number | null
          kr_storage_notice: string | null
          purchase_fee_rate: number
          purchase_rebate_rate: number
          rebate_active: boolean
          shipping_rebate_rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          b2b_note?: string | null
          id?: number
          kr_inbound_note?: string | null
          kr_release_base_fee?: number | null
          kr_storage_notice?: string | null
          purchase_fee_rate?: number
          purchase_rebate_rate?: number
          rebate_active?: boolean
          shipping_rebate_rate?: number
          updated_at?: string
        }
        Update: {
          b2b_note?: string | null
          id?: number
          kr_inbound_note?: string | null
          kr_release_base_fee?: number | null
          kr_storage_notice?: string | null
          purchase_fee_rate?: number
          purchase_rebate_rate?: number
          rebate_active?: boolean
          shipping_rebate_rate?: number
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          category_id: string | null
          content_html: string | null
          created_at: string
          description: string | null
          discount_price: number | null
          id: string
          is_published: boolean
          price: number
          slug: string
          thumbnail_url: string | null
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          content_html?: string | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          id?: string
          is_published?: boolean
          price?: number
          slug: string
          thumbnail_url?: string | null
          title: string
          type?: string
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          content_html?: string | null
          created_at?: string
          description?: string | null
          discount_price?: number | null
          id?: string
          is_published?: boolean
          price?: number
          slug?: string
          thumbnail_url?: string | null
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          business_info: Json | null
          created_at: string
          email: string
          id: string
          name: string | null
          phone: string | null
          role: string
          subscription_expires_at: string | null
          subscription_plan: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          business_info?: Json | null
          created_at?: string
          email: string
          id: string
          name?: string | null
          phone?: string | null
          role?: string
          subscription_expires_at?: string | null
          subscription_plan?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          business_info?: Json | null
          created_at?: string
          email?: string
          id?: string
          name?: string | null
          phone?: string | null
          role?: string
          subscription_expires_at?: string | null
          subscription_plan?: string
          updated_at?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          platform: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      review_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          resolved_at: string | null
          review_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          resolved_at?: string | null
          review_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          resolved_at?: string | null
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_reports_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "sourcing_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          content: string | null
          created_at: string
          id: string
          product_id: string
          rating: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          id?: string
          product_id: string
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string | null
          created_at?: string
          id?: string
          product_id?: string
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      search_history: {
        Row: {
          id: string
          keyword: string
          searched_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          keyword: string
          searched_at?: string
          user_id: string
        }
        Update: {
          id?: string
          keyword?: string
          searched_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shipping_addresses: {
        Row: {
          address: string
          address_detail: string | null
          created_at: string
          id: string
          is_default: boolean
          label: string
          phone: string
          postal_code: string | null
          recipient: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address: string
          address_detail?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          label: string
          phone: string
          postal_code?: string | null
          recipient: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string
          address_detail?: string | null
          created_at?: string
          id?: string
          is_default?: boolean
          label?: string
          phone?: string
          postal_code?: string | null
          recipient?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sourcing_orders: {
        Row: {
          admin_note: string | null
          business_info: Json | null
          cn_tracking_number: string | null
          created_at: string
          customer_notice: string | null
          customer_notice_at: string | null
          domestic_carrier: string | null
          exported_at: string | null
          fulfillment_stage: string | null
          id: string
          idempotency_key: string | null
          inspection_note: string | null
          inspection_result: string | null
          insurance_requested: boolean
          intl_paid_at: string | null
          intl_payment_key: string | null
          intl_quoted_at: string | null
          intl_shipping_fee: number | null
          items: NonNullable<Json>
          order_number: string
          packing_reinforce: boolean
          partner_order_no: string | null
          payment_key: string | null
          payment_method: string | null
          request_note: string | null
          rocket_growth: boolean
          service_fee: number
          shipping_address: Json | null
          shipping_fee: number
          shipping_method: string
          stage_history: NonNullable<Json>
          status: string
          stock_hold: boolean
          stock_location: string
          terms_agreed: Json | null
          total_cny: number
          total_krw: number
          tracking_number: string | null
          updated_at: string
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          business_info?: Json | null
          cn_tracking_number?: string | null
          created_at?: string
          customer_notice?: string | null
          customer_notice_at?: string | null
          domestic_carrier?: string | null
          exported_at?: string | null
          fulfillment_stage?: string | null
          id?: string
          idempotency_key?: string | null
          inspection_note?: string | null
          inspection_result?: string | null
          insurance_requested?: boolean
          intl_paid_at?: string | null
          intl_payment_key?: string | null
          intl_quoted_at?: string | null
          intl_shipping_fee?: number | null
          items?: NonNullable<Json>
          order_number: string
          packing_reinforce?: boolean
          partner_order_no?: string | null
          payment_key?: string | null
          payment_method?: string | null
          request_note?: string | null
          rocket_growth?: boolean
          service_fee?: number
          shipping_address?: Json | null
          shipping_fee?: number
          shipping_method?: string
          stage_history?: NonNullable<Json>
          status?: string
          stock_hold?: boolean
          stock_location?: string
          terms_agreed?: Json | null
          total_cny?: number
          total_krw?: number
          tracking_number?: string | null
          updated_at?: string
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          admin_note?: string | null
          business_info?: Json | null
          cn_tracking_number?: string | null
          created_at?: string
          customer_notice?: string | null
          customer_notice_at?: string | null
          domestic_carrier?: string | null
          exported_at?: string | null
          fulfillment_stage?: string | null
          id?: string
          idempotency_key?: string | null
          inspection_note?: string | null
          inspection_result?: string | null
          insurance_requested?: boolean
          intl_paid_at?: string | null
          intl_payment_key?: string | null
          intl_quoted_at?: string | null
          intl_shipping_fee?: number | null
          items?: NonNullable<Json>
          order_number?: string
          packing_reinforce?: boolean
          partner_order_no?: string | null
          payment_key?: string | null
          payment_method?: string | null
          request_note?: string | null
          rocket_growth?: boolean
          service_fee?: number
          shipping_address?: Json | null
          shipping_fee?: number
          shipping_method?: string
          stage_history?: NonNullable<Json>
          status?: string
          stock_hold?: boolean
          stock_location?: string
          terms_agreed?: Json | null
          total_cny?: number
          total_krw?: number
          tracking_number?: string | null
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      sourcing_products: {
        Row: {
          created_at: string
          id: string
          images: Json | null
          price_cny: number
          price_krw: number
          product_id: string
          seller: Json | null
          skus: Json | null
          stock: number | null
          title: string
          title_zh: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          images?: Json | null
          price_cny: number
          price_krw: number
          product_id: string
          seller?: Json | null
          skus?: Json | null
          stock?: number | null
          title: string
          title_zh?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          images?: Json | null
          price_cny?: number
          price_krw?: number
          product_id?: string
          seller?: Json | null
          skus?: Json | null
          stock?: number | null
          title?: string
          title_zh?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sourcing_reviews: {
        Row: {
          comment: string | null
          created_at: string
          hidden_at: string | null
          id: string
          order_id: string
          product_ids: string[]
          rating: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          created_at?: string
          hidden_at?: string | null
          id?: string
          order_id: string
          product_ids?: string[]
          rating: number
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          hidden_at?: string | null
          id?: string
          order_id?: string
          product_ids?: string[]
          rating?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sourcing_reviews_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "sourcing_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sourcing_wishlist_items: {
        Row: {
          added_at: string
          id: string
          image: string | null
          price_cny: number | null
          price_krw: number | null
          product_id: string
          seller_name: string | null
          title: string
          title_zh: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          image?: string | null
          price_cny?: number | null
          price_krw?: number | null
          product_id: string
          seller_name?: string | null
          title: string
          title_zh?: string | null
          user_id: string
        }
        Update: {
          added_at?: string
          id?: string
          image?: string | null
          price_cny?: number | null
          price_krw?: number | null
          product_id?: string
          seller_name?: string | null
          title?: string
          title_zh?: string | null
          user_id?: string
        }
        Relationships: []
      }
      stock_releases: {
        Row: {
          created_at: string
          domestic_carrier: string | null
          exported_at: string | null
          fee_krw: number | null
          id: string
          items: NonNullable<Json>
          note: string | null
          order_id: string
          paid_at: string | null
          payment_key: string | null
          quoted_at: string | null
          release_no: number
          shipping_address: NonNullable<Json>
          shipping_method: string
          status: string
          tracking_number: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domestic_carrier?: string | null
          exported_at?: string | null
          fee_krw?: number | null
          id?: string
          items: NonNullable<Json>
          note?: string | null
          order_id: string
          paid_at?: string | null
          payment_key?: string | null
          quoted_at?: string | null
          release_no: number
          shipping_address: NonNullable<Json>
          shipping_method?: string
          status?: string
          tracking_number?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          domestic_carrier?: string | null
          exported_at?: string | null
          fee_krw?: number | null
          id?: string
          items?: NonNullable<Json>
          note?: string | null
          order_id?: string
          paid_at?: string | null
          payment_key?: string | null
          quoted_at?: string | null
          release_no?: number
          shipping_address?: NonNullable<Json>
          shipping_method?: string
          status?: string
          tracking_number?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_releases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "sourcing_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          payment_key: string | null
          plan: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          payment_key?: string | null
          plan: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          payment_key?: string | null
          plan?: string
          user_id?: string
        }
        Relationships: []
      }
      translation_api_usage_daily: {
        Row: {
          api_calls: number
          direction: string
          model: string
          source: string
          text_items: number
          updated_at: string
          usage_date: string
        }
        ComputedFields: never
        Insert: {
          api_calls?: number
          direction: string
          model: string
          source?: string
          text_items?: number
          updated_at?: string
          usage_date: string
        }
        Update: {
          api_calls?: number
          direction?: string
          model?: string
          source?: string
          text_items?: number
          updated_at?: string
          usage_date?: string
        }
        Relationships: []
      }
      translation_cache: {
        Row: {
          created_at: string | null
          direction: string
          original: string
          translated: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          direction: string
          original: string
          translated: string
        }
        Update: {
          created_at?: string | null
          direction?: string
          original?: string
          translated?: string
        }
        Relationships: []
      }
      user_api_usage_daily: {
        Row: {
          calls: number
          feature: string
          updated_at: string
          usage_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          feature: string
          updated_at?: string
          usage_date: string
          user_id: string
        }
        Update: {
          calls?: number
          feature?: string
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_user_id: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_user_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          blocked_user_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      wishlist_items: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      consume_api_budget: {
        Args: { p_date: string; p_key: string; p_limit: number }
        Returns: boolean
      }
      consume_user_quota: {
        Args: {
          p_date: string
          p_feature: string
          p_limit: number
          p_user_id: string
        }
        Returns: boolean
      }
      get_seller_stats: {
        Args: { p_seller_id: string }
        Returns: {
          delivered_orders: number
          inspected_orders: number
          issue_orders: number
        }[]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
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
