
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ingredient_movements": {
                  Row: {
                    "id": string,"ingredient_id": string,"moved_at": string,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"notes": string | null,"performed_by": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id": string | null,"reference_type": string | null,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"ingredient_id": string,"moved_at"?: string,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"notes"?: string | null,"performed_by": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id"?: string | null,"reference_type"?: string | null,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number
                  }
                  Update: {
                    "id"?: string,"ingredient_id"?: string,"moved_at"?: string,"movement_type"?: Database["public"]['Enums']["ingredient_movement_type"],"notes"?: string | null,"performed_by"?: string,"quantity_after"?: number,"quantity_before"?: number,"quantity_change"?: number,"reference_id"?: string | null,"reference_type"?: string | null,"unit_cost_snapshot"?: number,"value_after"?: number,"value_before"?: number,"value_change"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ingredient_movements_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: false
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ingredient_movements_performed_by_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ingredient_stock_balances": {
                  Row: {
                    "ingredient_id": string,"quantity_on_hand": number,"total_value": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ingredient_id": string,"quantity_on_hand"?: number,"total_value"?: number,"updated_at"?: string
                  }
                  Update: {
                    "ingredient_id"?: string,"quantity_on_hand"?: number,"total_value"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ingredient_stock_balances_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: true
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    }
                  ]
                },"ingredients": {
                  Row: {
                    "base_unit": Database["public"]['Enums']["base_unit"],"code": string,"created_at": string,"id": string,"is_active": boolean,"min_stock_threshold": number,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_unit": Database["public"]['Enums']["base_unit"],"code": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"min_stock_threshold"?: number,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "base_unit"?: Database["public"]['Enums']["base_unit"],"code"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"min_stock_threshold"?: number,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"product_movements": {
                  Row: {
                    "id": string,"moved_at": string,"movement_type": Database["public"]['Enums']["product_movement_type"],"notes": string | null,"performed_by": string,"product_id": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id": string | null,"reference_type": string | null,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"moved_at"?: string,"movement_type": Database["public"]['Enums']["product_movement_type"],"notes"?: string | null,"performed_by": string,"product_id": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id"?: string | null,"reference_type"?: string | null,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number
                  }
                  Update: {
                    "id"?: string,"moved_at"?: string,"movement_type"?: Database["public"]['Enums']["product_movement_type"],"notes"?: string | null,"performed_by"?: string,"product_id"?: string,"quantity_after"?: number,"quantity_before"?: number,"quantity_change"?: number,"reference_id"?: string | null,"reference_type"?: string | null,"unit_cost_snapshot"?: number,"value_after"?: number,"value_before"?: number,"value_change"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_movements_performed_by_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"product_stock_balances": {
                  Row: {
                    "product_id": string,"quantity_on_hand": number,"total_value": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "product_id": string,"quantity_on_hand"?: number,"total_value"?: number,"updated_at"?: string
                  }
                  Update: {
                    "product_id"?: string,"quantity_on_hand"?: number,"total_value"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_stock_balances_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"production_batches": {
                  Row: {
                    "id": string,"idempotency_key": string,"notes": string | null,"produced_at": string,"produced_by": string,"product_id": string,"quantity_produced": number,"reference_code": string,"total_ingredient_cost": number,"unit_cost_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"idempotency_key": string,"notes"?: string | null,"produced_at"?: string,"produced_by": string,"product_id": string,"quantity_produced": number,"reference_code": string,"total_ingredient_cost": number,"unit_cost_snapshot": number
                  }
                  Update: {
                    "id"?: string,"idempotency_key"?: string,"notes"?: string | null,"produced_at"?: string,"produced_by"?: string,"product_id"?: string,"quantity_produced"?: number,"reference_code"?: string,"total_ingredient_cost"?: number,"unit_cost_snapshot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_batches_produced_by_fkey"
      columns: ["produced_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"production_consumptions": {
                  Row: {
                    "consumed_quantity": number,"created_at": string,"id": string,"ingredient_id": string,"production_batch_id": string,"total_cost": number,"unit_cost_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "consumed_quantity": number,"created_at"?: string,"id"?: string,"ingredient_id": string,"production_batch_id": string,"total_cost": number,"unit_cost_snapshot": number
                  }
                  Update: {
                    "consumed_quantity"?: number,"created_at"?: string,"id"?: string,"ingredient_id"?: string,"production_batch_id"?: string,"total_cost"?: number,"unit_cost_snapshot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "production_consumptions_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: false
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_consumptions_production_batch_id_fkey"
      columns: ["production_batch_id"]
isOneToOne: false
      referencedRelation: "production_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_consumptions_production_batch_id_fkey"
      columns: ["production_batch_id"]
isOneToOne: false
      referencedRelation: "v_production_batches_operational"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "code": string,"created_at": string,"description": string | null,"id": string,"is_active": boolean,"min_stock_threshold": number,"name": string,"selling_price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"min_stock_threshold"?: number,"name": string,"selling_price": number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"min_stock_threshold"?: number,"name"?: string,"selling_price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"role": Database["public"]['Enums']["user_role"],"status": Database["public"]['Enums']["account_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id": string,"role": Database["public"]['Enums']["user_role"],"status"?: Database["public"]['Enums']["account_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"role"?: Database["public"]['Enums']["user_role"],"status"?: Database["public"]['Enums']["account_status"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recipe_items": {
                  Row: {
                    "batch_output_quantity": number,"created_at": string,"id": string,"ingredient_id": string,"is_active": boolean,"product_id": string,"quantity_required": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_output_quantity"?: number,"created_at"?: string,"id"?: string,"ingredient_id": string,"is_active"?: boolean,"product_id": string,"quantity_required": number,"updated_at"?: string
                  }
                  Update: {
                    "batch_output_quantity"?: number,"created_at"?: string,"id"?: string,"ingredient_id"?: string,"is_active"?: boolean,"product_id"?: string,"quantity_required"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_items_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: false
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"sale_items": {
                  Row: {
                    "created_at": string,"id": string,"line_cogs": number,"line_revenue": number,"product_id": string,"quantity_sold": number,"sale_id": string,"unit_cost_snapshot": number,"unit_price_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"line_cogs": number,"line_revenue": number,"product_id": string,"quantity_sold": number,"sale_id": string,"unit_cost_snapshot": number,"unit_price_snapshot": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"line_cogs"?: number,"line_revenue"?: number,"product_id"?: string,"quantity_sold"?: number,"sale_id"?: string,"unit_cost_snapshot"?: number,"unit_price_snapshot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "v_sales_operational"
      referencedColumns: ["id"]
    }
                  ]
                },"sales": {
                  Row: {
                    "id": string,"idempotency_key": string,"notes": string | null,"reference_code": string,"sold_at": string,"sold_by": string,"total_cogs": number,"total_revenue": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"idempotency_key": string,"notes"?: string | null,"reference_code": string,"sold_at"?: string,"sold_by": string,"total_cogs": number,"total_revenue": number
                  }
                  Update: {
                    "id"?: string,"idempotency_key"?: string,"notes"?: string | null,"reference_code"?: string,"sold_at"?: string,"sold_by"?: string,"total_cogs"?: number,"total_revenue"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_sold_by_fkey"
      columns: ["sold_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "v_ingredient_movements_operational": {
                  Row: {
                    "id": string,"ingredient_id": string,"moved_at": string,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"notes": string | null,"performed_by": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id": string | null,"reference_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"ingredient_id"?: string | null,"moved_at"?: string | null,"movement_type"?: Database["public"]['Enums']["ingredient_movement_type"] | null,"notes"?: string | null,"performed_by"?: string | null,"quantity_after"?: number | null,"quantity_before"?: number | null,"quantity_change"?: number | null,"reference_id"?: string | null,"reference_type"?: string | null
                         }
                        Update: {
                           "id"?: string | null,"ingredient_id"?: string | null,"moved_at"?: string | null,"movement_type"?: Database["public"]['Enums']["ingredient_movement_type"] | null,"notes"?: string | null,"performed_by"?: string | null,"quantity_after"?: number | null,"quantity_before"?: number | null,"quantity_change"?: number | null,"reference_id"?: string | null,"reference_type"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "ingredient_movements_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: false
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ingredient_movements_performed_by_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"v_ingredient_stock_quantities": {
                  Row: {
                    "ingredient_id": string,"quantity_on_hand": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "ingredient_id"?: string | null,"quantity_on_hand"?: number | null,"updated_at"?: string | null
                         }
                        Update: {
                           "ingredient_id"?: string | null,"quantity_on_hand"?: number | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "ingredient_stock_balances_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: true
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    }
                  ]
                },"v_product_movements_operational": {
                  Row: {
                    "id": string,"moved_at": string,"movement_type": Database["public"]['Enums']["product_movement_type"],"notes": string | null,"performed_by": string,"product_id": string,"quantity_after": number,"quantity_before": number,"quantity_change": number,"reference_id": string | null,"reference_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"moved_at"?: string | null,"movement_type"?: Database["public"]['Enums']["product_movement_type"] | null,"notes"?: string | null,"performed_by"?: string | null,"product_id"?: string | null,"quantity_after"?: number | null,"quantity_before"?: number | null,"quantity_change"?: number | null,"reference_id"?: string | null,"reference_type"?: string | null
                         }
                        Update: {
                           "id"?: string | null,"moved_at"?: string | null,"movement_type"?: Database["public"]['Enums']["product_movement_type"] | null,"notes"?: string | null,"performed_by"?: string | null,"product_id"?: string | null,"quantity_after"?: number | null,"quantity_before"?: number | null,"quantity_change"?: number | null,"reference_id"?: string | null,"reference_type"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "product_movements_performed_by_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"v_product_stock_quantities": {
                  Row: {
                    "product_id": string,"quantity_on_hand": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "product_id"?: string | null,"quantity_on_hand"?: number | null,"updated_at"?: string | null
                         }
                        Update: {
                           "product_id"?: string | null,"quantity_on_hand"?: number | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "product_stock_balances_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"v_production_batches_operational": {
                  Row: {
                    "id": string,"idempotency_key": string,"notes": string | null,"produced_at": string,"produced_by": string,"product_id": string,"quantity_produced": number,"reference_code": string
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"idempotency_key"?: string | null,"notes"?: string | null,"produced_at"?: string | null,"produced_by"?: string | null,"product_id"?: string | null,"quantity_produced"?: number | null,"reference_code"?: string | null
                         }
                        Update: {
                           "id"?: string | null,"idempotency_key"?: string | null,"notes"?: string | null,"produced_at"?: string | null,"produced_by"?: string | null,"product_id"?: string | null,"quantity_produced"?: number | null,"reference_code"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "production_batches_produced_by_fkey"
      columns: ["produced_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_batches_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    }
                  ]
                },"v_production_consumptions_operational": {
                  Row: {
                    "consumed_quantity": number,"created_at": string,"id": string,"ingredient_id": string,"production_batch_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "consumed_quantity"?: number | null,"created_at"?: string | null,"id"?: string | null,"ingredient_id"?: string | null,"production_batch_id"?: string | null
                         }
                        Update: {
                           "consumed_quantity"?: number | null,"created_at"?: string | null,"id"?: string | null,"ingredient_id"?: string | null,"production_batch_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "production_consumptions_ingredient_id_fkey"
      columns: ["ingredient_id"]
isOneToOne: false
      referencedRelation: "ingredients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_consumptions_production_batch_id_fkey"
      columns: ["production_batch_id"]
isOneToOne: false
      referencedRelation: "production_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "production_consumptions_production_batch_id_fkey"
      columns: ["production_batch_id"]
isOneToOne: false
      referencedRelation: "v_production_batches_operational"
      referencedColumns: ["id"]
    }
                  ]
                },"v_sale_items_operational": {
                  Row: {
                    "created_at": string,"id": string,"line_revenue": number,"product_id": string,"quantity_sold": number,"sale_id": string,"unit_price_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"id"?: string | null,"line_revenue"?: number | null,"product_id"?: string | null,"quantity_sold"?: number | null,"sale_id"?: string | null,"unit_price_snapshot"?: number | null
                         }
                        Update: {
                           "created_at"?: string | null,"id"?: string | null,"line_revenue"?: number | null,"product_id"?: string | null,"quantity_sold"?: number | null,"sale_id"?: string | null,"unit_price_snapshot"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "sale_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sale_items_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "v_sales_operational"
      referencedColumns: ["id"]
    }
                  ]
                },"v_sales_operational": {
                  Row: {
                    "id": string,"idempotency_key": string,"notes": string | null,"reference_code": string,"sold_at": string,"sold_by": string,"total_revenue": number
                  }
                  ComputedFields: never
                  Insert: {
                           "id"?: string | null,"idempotency_key"?: string | null,"notes"?: string | null,"reference_code"?: string | null,"sold_at"?: string | null,"sold_by"?: string | null,"total_revenue"?: number | null
                         }
                        Update: {
                           "id"?: string | null,"idempotency_key"?: string | null,"notes"?: string | null,"reference_code"?: string | null,"sold_at"?: string | null,"sold_by"?: string | null,"total_revenue"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "sales_sold_by_fkey"
      columns: ["sold_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "complete_sale":
{ Args: { "p_idempotency_key": string,"p_items": Json,"p_notes"?: string | null }; Returns: {
              "notes": string | null,"reference_code": string,"sale_id": string,"sold_at": string,"sold_by": string,"total_revenue": number,"was_duplicate": boolean
            }[]
                           },
"confirm_production":
{ Args: { "p_batch_count": number,"p_idempotency_key": string,"p_notes"?: string | null,"p_product_id": string }; Returns: {
              "batch_id": string,"notes": string | null,"produced_at": string,"produced_by": string,"product_id": string,"quantity_produced": number,"reference_code": string,"was_duplicate": boolean
            }[]
                           },
"get_active_user_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"get_owner_ingredient_movements":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,
"ingredient_id": string,
"moved_at": string,
"movement_type": Database["public"]['Enums']["ingredient_movement_type"],
"notes": string | null,
"performed_by": string,
"quantity_after": number,
"quantity_before": number,
"quantity_change": number,
"reference_id": string | null,
"reference_type": string | null,
"unit_cost_snapshot": number,
"value_after": number,
"value_before": number,
"value_change": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "ingredient_movements"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_owner_ingredient_stock_balances":
{ Args: Record<PropertyKey, never>; Returns: {
              "ingredient_id": string,"quantity_on_hand": number,"total_value": number,"updated_at": string,"weighted_avg_unit_cost": number
            }[]
                           },
"get_owner_product_movements":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,
"moved_at": string,
"movement_type": Database["public"]['Enums']["product_movement_type"],
"notes": string | null,
"performed_by": string,
"product_id": string,
"quantity_after": number,
"quantity_before": number,
"quantity_change": number,
"reference_id": string | null,
"reference_type": string | null,
"unit_cost_snapshot": number,
"value_after": number,
"value_before": number,
"value_change": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "product_movements"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_owner_product_stock_balances":
{ Args: Record<PropertyKey, never>; Returns: {
              "product_id": string,"quantity_on_hand": number,"total_value": number,"updated_at": string,"weighted_avg_unit_cost": number
            }[]
                           },
"get_owner_production_batches":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,
"idempotency_key": string,
"notes": string | null,
"produced_at": string,
"produced_by": string,
"product_id": string,
"quantity_produced": number,
"reference_code": string,
"total_ingredient_cost": number,
"unit_cost_snapshot": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "production_batches"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_owner_production_consumptions":
{ Args: Record<PropertyKey, never>; Returns: {
              "consumed_quantity": number,
"created_at": string,
"id": string,
"ingredient_id": string,
"production_batch_id": string,
"total_cost": number,
"unit_cost_snapshot": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "production_consumptions"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_owner_sale_items":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"estimated_line_gross_profit": number,"id": string,"line_cogs": number,"line_revenue": number,"product_id": string,"quantity_sold": number,"sale_id": string,"unit_cost_snapshot": number,"unit_price_snapshot": number
            }[]
                           },
"get_owner_sales":
{ Args: Record<PropertyKey, never>; Returns: {
              "estimated_gross_profit": number,"id": string,"idempotency_key": string,"notes": string,"reference_code": string,"sold_at": string,"sold_by": string,"total_cogs": number,"total_revenue": number
            }[]
                           },
"get_report_ingredient_movements_summary":
{ Args: { "p_end_date": string,"p_start_date": string }; Returns: {
              "event_count": number,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"total_abs_value": number,"total_value_change": number
            }[]
                           },
"get_report_inventory_summary":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_ingredient_count": number,"active_product_count": number,"critical_ingredient_count": number,"critical_product_count": number,"ingredient_inventory_valuation": number,"ingredient_stock_items": Json,"low_stock_ingredient_count": number,"low_stock_product_count": number,"product_inventory_valuation": number,"product_stock_items": Json,"total_inventory_valuation": number,"total_product_units_on_hand": number
            }[]
                           },
"get_report_product_sales":
{ Args: { "p_end_date": string,"p_start_date": string }; Returns: {
              "cogs": number,"estimated_gross_margin_pct": number,"estimated_gross_profit": number,"is_active": boolean,"product_code": string,"product_id": string,"product_name": string,"quantity_sold": number,"revenue": number,"transaction_count": number
            }[]
                           },
"get_report_production_consumption":
{ Args: { "p_end_date": string,"p_start_date": string }; Returns: {
              "base_unit": Database["public"]['Enums']["base_unit"],"ingredient_code": string,"ingredient_id": string,"ingredient_name": string,"is_active": boolean,"production_batch_count": number,"total_consumed_quantity": number,"total_cost": number
            }[]
                           },
"get_report_production_summary":
{ Args: { "p_end_date": string,"p_start_date": string }; Returns: {
              "average_unit_cost": number,"product_breakdown": Json,"total_batches": number,"total_production_cost": number,"total_units_produced": number
            }[]
                           },
"get_report_production_trend":
{ Args: { "p_end_date": string,"p_granularity"?: string,"p_start_date": string }; Returns: {
              "batch_count": number,"bucket_date": string,"production_cost": number,"units_produced": number
            }[]
                           },
"get_report_sales_summary":
{ Args: { "p_end_date": string,"p_start_date": string }; Returns: {
              "average_transaction_value": number,"completed_transactions": number,"estimated_gross_margin_pct": number,"estimated_gross_profit": number,"total_cogs": number,"total_revenue": number,"units_sold": number
            }[]
                           },
"get_report_sales_trend":
{ Args: { "p_end_date": string,"p_granularity"?: string,"p_start_date": string }; Returns: {
              "bucket_date": string,"cogs": number,"estimated_gross_profit": number,"revenue": number,"transaction_count": number
            }[]
                           },
"has_active_role":
{ Args: { "allowed_roles": (Database["public"]['Enums']["user_role"])[] }; Returns: boolean
                           },
"is_active_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_active_user":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"record_ingredient_stock_adjustment":
{ Args: { "p_direction": string,"p_idempotency_key": string,"p_ingredient_id": string,"p_notes"?: string | null,"p_quantity": number,"p_reason": string }; Returns: {
              "ingredient_id": string,"moved_at": string,"movement_id": string,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"notes": string | null,"quantity_after": number,"quantity_before": number,"quantity_change": number,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number,"was_duplicate": boolean,"weighted_avg_unit_cost": number
            }[]
                           },
"record_ingredient_stock_intake":
{ Args: { "p_idempotency_key": string,"p_ingredient_id": string,"p_notes"?: string | null,"p_quantity": number,"p_supplier_name"?: string | null,"p_unit_cost": number }; Returns: {
              "ingredient_id": string,"moved_at": string,"movement_id": string,"movement_type": Database["public"]['Enums']["ingredient_movement_type"],"notes": string | null,"quantity_after": number,"quantity_before": number,"quantity_change": number,"unit_cost_snapshot": number,"value_after": number,"value_before": number,"value_change": number,"was_duplicate": boolean,"weighted_avg_unit_cost": number
            }[]
                           },
"save_product_recipe":
{ Args: { "p_batch_output_quantity": number,"p_items": Json,"p_mode"?: string,"p_product_id": string }; Returns: {
              "batch_output_quantity": number,"ingredient_count": number,"is_active": boolean,"product_id": string,"updated_at": string
            }[]
                           },
"set_product_recipe_active_status":
{ Args: { "p_is_active": boolean,"p_product_id": string }; Returns: {
              "ingredient_count": number,"is_active": boolean,"product_id": string,"updated_at": string
            }[]
                           }
          }
          Enums: {
            "account_status": "active"|"inactive","base_unit": "g"|"ml"|"pcs","ingredient_movement_type": "stock_in"|"production_consumption"|"adjustment_in"|"adjustment_out","product_movement_type": "production_output"|"sale_deduction"|"adjustment_in"|"adjustment_out","user_role": "owner"|"production_staff"|"cashier"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "account_status": ["active", "inactive"],"base_unit": ["g", "ml", "pcs"],"ingredient_movement_type": ["stock_in", "production_consumption", "adjustment_in", "adjustment_out"],"product_movement_type": ["production_output", "sale_deduction", "adjustment_in", "adjustment_out"],"user_role": ["owner", "production_staff", "cashier"]
          }
        }
} as const
