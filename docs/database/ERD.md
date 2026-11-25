# StockWise — Entity Relationship Diagram (ERD)

This document describes the relational schema implemented in Phase 2A for StockWise (single-location bakery, Indonesian Rupiah currency, production-based inventory architecture).

## Schema Scope

- **Application tables (`public` schema):** Exactly **12** base tables.
- **Platform authentication table (`auth` schema):** `auth.users` (managed by Supabase Auth; not counted as an application table).
- **Separate inventory domains:** Raw ingredients (`ingredients`, `ingredient_stock_balances`, `ingredient_movements`) and finished products (`products`, `product_stock_balances`, `product_movements`) are strictly separated.
- **Deletion policy:** All foreign keys use `ON DELETE RESTRICT` so historical movements, production batches, and sales can never be silently cascaded or deleted. Master data uses soft deactivation (`is_active = false` / `status = 'inactive'`).

---

## Entity Relationship Diagram

```mermaid
erDiagram
    auth_users {
        uuid id PK
    }

    profiles {
        uuid id PK, FK "references auth.users(id)"
        text full_name
        user_role role "owner | production_staff | cashier"
        account_status status "active | inactive"
        timestamptz created_at
        timestamptz updated_at
    }

    ingredients {
        uuid id PK
        text code UK
        text name
        base_unit base_unit "g | ml | pcs"
        numeric min_stock_threshold "numeric(14,3)"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    products {
        uuid id PK
        text code UK
        text name
        text description
        numeric selling_price "numeric(16,2) IDR"
        integer min_stock_threshold
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    recipe_items {
        uuid id PK
        uuid product_id FK, UK "unique(product_id, ingredient_id)"
        uuid ingredient_id FK, UK
        numeric quantity_required "numeric(14,3) per 1 product unit"
        timestamptz created_at
        timestamptz updated_at
    }

    ingredient_stock_balances {
        uuid ingredient_id PK, FK "references ingredients(id)"
        numeric quantity_on_hand "numeric(14,3) >= 0"
        numeric total_value "numeric(16,2) IDR >= 0"
        timestamptz updated_at
    }

    product_stock_balances {
        uuid product_id PK, FK "references products(id)"
        integer quantity_on_hand "integer >= 0"
        numeric total_value "numeric(16,2) IDR >= 0"
        timestamptz updated_at
    }

    ingredient_movements {
        uuid id PK
        uuid ingredient_id FK
        ingredient_movement_type movement_type
        numeric quantity_change "numeric(14,3) signed"
        numeric unit_cost_snapshot "numeric(16,4) IDR"
        numeric value_change "numeric(16,2) signed IDR"
        numeric quantity_before "numeric(14,3)"
        numeric quantity_after "numeric(14,3)"
        numeric value_before "numeric(16,2)"
        numeric value_after "numeric(16,2)"
        text reference_type
        uuid reference_id
        uuid performed_by FK "references profiles(id)"
        text notes
        timestamptz moved_at
    }

    product_movements {
        uuid id PK
        uuid product_id FK
        product_movement_type movement_type
        integer quantity_change "signed"
        numeric unit_cost_snapshot "numeric(16,4) IDR"
        numeric value_change "numeric(16,2) signed IDR"
        integer quantity_before
        integer quantity_after
        numeric value_before "numeric(16,2)"
        numeric value_after "numeric(16,2)"
        text reference_type
        uuid reference_id
        uuid performed_by FK "references profiles(id)"
        text notes
        timestamptz moved_at
    }

    production_batches {
        uuid id PK
        text reference_code UK
        uuid product_id FK
        integer quantity_produced
        numeric total_ingredient_cost "numeric(16,2) IDR"
        numeric unit_cost_snapshot "numeric(16,4) IDR"
        uuid produced_by FK "references profiles(id)"
        text notes
        text idempotency_key UK
        timestamptz produced_at
    }

    production_consumptions {
        uuid id PK
        uuid production_batch_id FK, UK "unique(production_batch_id, ingredient_id)"
        uuid ingredient_id FK, UK
        numeric consumed_quantity "numeric(14,3)"
        numeric unit_cost_snapshot "numeric(16,4) IDR"
        numeric total_cost "numeric(16,2) IDR"
        timestamptz created_at
    }

    sales {
        uuid id PK
        text reference_code UK
        uuid sold_by FK "references profiles(id)"
        numeric total_revenue "numeric(16,2) IDR"
        numeric total_cogs "numeric(16,2) IDR"
        text notes
        text idempotency_key UK
        timestamptz sold_at
    }

    sale_items {
        uuid id PK
        uuid sale_id FK, UK "unique(sale_id, product_id)"
        uuid product_id FK, UK
        integer quantity_sold
        numeric unit_price_snapshot "numeric(16,2) IDR"
        numeric unit_cost_snapshot "numeric(16,4) IDR"
        numeric line_revenue "numeric(16,2) IDR"
        numeric line_cogs "numeric(16,2) IDR"
        timestamptz created_at
    }

    auth_users ||--o| profiles : "maps 1:1 (ON DELETE RESTRICT)"

    ingredients ||--|| ingredient_stock_balances : "has current balance"
    products ||--|| product_stock_balances : "has current balance"

    products ||--o{ recipe_items : "defined by"
    ingredients ||--o{ recipe_items : "used in"

    ingredients ||--o{ ingredient_movements : "audited in"
    profiles ||--o{ ingredient_movements : "performed by"

    products ||--o{ product_movements : "audited in"
    profiles ||--o{ product_movements : "performed by"

    products ||--o{ production_batches : "produced as"
    profiles ||--o{ production_batches : "recorded by"
    production_batches ||--|{ production_consumptions : "consumes ingredients"
    ingredients ||--o{ production_consumptions : "consumed in"

    profiles ||--o{ sales : "recorded by"
    sales ||--|{ sale_items : "contains lines"
    products ||--o{ sale_items : "sold as"
```

---

## Domain Grouping Summary

| Domain | Tables | Responsibility |
|---|---|---|
| **User Management** | `profiles` | Authoritative staff roles (`owner`, `production_staff`, `cashier`) and account activation state linked 1:1 to `auth.users`. |
| **Master Data** | `ingredients`, `products`, `recipe_items` | Canonical raw ingredient catalog, finished bakery product catalog, and per-unit recipe formulas. |
| **Inventory Management** | `ingredient_stock_balances`, `product_stock_balances`, `ingredient_movements`, `product_movements` | Separate 1:1 stock/valuation balances and append-only audit ledgers for raw ingredients and finished products. |
| **Production Management** | `production_batches`, `production_consumptions` | Immutable batch production headers and consumed ingredient cost snapshots (Phase 3 atomic execution). |
| **Sales Management** | `sales`, `sale_items` | Immutable POS/sales headers and line-item price/COGS snapshots deducting finished product stock only (Phase 3 atomic execution). |
