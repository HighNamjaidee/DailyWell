-- ============================================================================
-- DailyWell (Bestie's house / BHouse & Daily Well)
-- PostgreSQL Database Schema (DDL) & Initial Seed Script (v3.2)
-- อ้างอิงสเปก: DailyWell_SRS_v3 (v3.2), Design System v2.0,
--              DailyWell_Formatted_Store_Data_Template, และ VAL-01..VAL-39
-- รองรับ: Multi-Tenant, Soft Delete (is_deleted, deleted_at, deleted_by),
--          Timestamps, Audit Logs, Theme Presets (OWNER-only edit/save),
--          Product Promo Packages (จับคู่ลดราคา / 2 แถม 1), BOM/Inventory,
--          Order Review, Transfer Alerts, POS/Delivery, Members/Packages
-- ============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS dailywell;
SET search_path TO dailywell, public;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ตารางแพ็กเกจและโควตา (Subscription Plans & Quotas)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_plans (
    plan_id               BIGSERIAL PRIMARY KEY,
    plan_code             VARCHAR(40) NOT NULL UNIQUE,
    plan_name             VARCHAR(120) NOT NULL,
    monthly_price_thb     NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (monthly_price_thb >= 0),
    branches_quota        INTEGER NOT NULL DEFAULT 1 CHECK (branches_quota >= 1),
    staff_quota           INTEGER NOT NULL DEFAULT 1 CHECK (staff_quota >= 0),
    monthly_orders_quota  INTEGER NOT NULL DEFAULT 250 CHECK (monthly_orders_quota >= 0),
    menu_skus_quota       INTEGER NOT NULL DEFAULT 15 CHECK (menu_skus_quota >= 0),
    bom_lines_quota       INTEGER NOT NULL DEFAULT 100 CHECK (bom_lines_quota >= 0),
    admin_only_assign     BOOLEAN NOT NULL DEFAULT FALSE,
    purge_exempt          BOOLEAN NOT NULL DEFAULT FALSE,
    description           TEXT,
    is_deleted            BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at            TIMESTAMPTZ,
    deleted_by            VARCHAR(100),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. ตารางร้านค้า / ผู้เช่า (Tenants / Shops)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenants (
    tenant_id             BIGSERIAL PRIMARY KEY,
    shop_code             VARCHAR(40) NOT NULL UNIQUE,
    shop_slug             VARCHAR(80) NOT NULL UNIQUE,
    shop_name             VARCHAR(180) NOT NULL,
    brand_name            VARCHAR(180) NOT NULL,
    status                VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
                          CHECK (status IN ('ACTIVE', 'TRIAL', 'SUSPENDED', 'ARCHIVED')),
    plan_code             VARCHAR(40) NOT NULL REFERENCES subscription_plans(plan_code),
    payment_status        VARCHAR(32) NOT NULL DEFAULT 'PENDING'
                          CHECK (payment_status IN ('ADMIN_GRANTED_FREE', 'PAID', 'PENDING', 'PAST_DUE', 'EXPIRED')),
    subscription_start_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expiry_date           TIMESTAMPTZ,
    target_gp_percent     NUMERIC(6, 2) NOT NULL DEFAULT 49.47,
    target_avg_ticket_thb NUMERIC(12, 2) NOT NULL DEFAULT 65.00 CHECK (target_avg_ticket_thb >= 0),
    owner_google_email    VARCHAR(180),
    last_login_at         TIMESTAMPTZ,
    is_deleted            BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at            TIMESTAMPTZ,
    deleted_by            VARCHAR(100),
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenants_shop_code ON tenants (shop_code);
CREATE INDEX IF NOT EXISTS idx_tenants_plan_code ON tenants (plan_code);

-- ----------------------------------------------------------------------------
-- 3. ตารางสาขา (Branches: BR-01, BR-02, ...)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branches (
    branch_id                BIGSERIAL PRIMARY KEY,
    branch_code              VARCHAR(32) NOT NULL UNIQUE,
    shop_code                VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_name              VARCHAR(180) NOT NULL,
    address                  TEXT,
    phone                    VARCHAR(40),
    open_time                TIME NOT NULL DEFAULT '10:00:00',
    close_time               TIME NOT NULL DEFAULT '18:30:00',
    season_type              VARCHAR(24) NOT NULL DEFAULT 'REGULAR'
                             CHECK (season_type IN ('REGULAR', 'SUMMER', 'TERM_BREAK')),
    operating_days_per_month INTEGER NOT NULL DEFAULT 22 CHECK (operating_days_per_month >= 0),
    daily_sales_target_thb   NUMERIC(12, 2) NOT NULL DEFAULT 11007.00 CHECK (daily_sales_target_thb >= 0),
    capex_standard_thb       NUMERIC(12, 2) NOT NULL DEFAULT 102000.00 CHECK (capex_standard_thb >= 0),
    capex_budget_thb         NUMERIC(12, 2) NOT NULL DEFAULT 37000.00 CHECK (capex_budget_thb >= 0),
    monthly_depreciation_thb NUMERIC(12, 2) NOT NULL DEFAULT 1033.33 CHECK (monthly_depreciation_thb >= 0),
    is_deleted               BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at               TIMESTAMPTZ,
    deleted_by               VARCHAR(100),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_branches_shop_code ON branches (shop_code);

-- ----------------------------------------------------------------------------
-- 4. ตารางบัญชีรับโอนและพร้อมเพย์แยกตามสาขา (11_Branch_Payment_Accounts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branch_payment_accounts (
    account_id         BIGSERIAL PRIMARY KEY,
    account_rule_id    VARCHAR(40) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code        VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    branch_name        VARCHAR(180),
    promptpay_type     VARCHAR(24) NOT NULL DEFAULT 'PHONE'
                       CHECK (promptpay_type IN ('PHONE', 'NATIONAL_ID', 'EWALLET', 'NONE')),
    promptpay_id       VARCHAR(64),
    bank_name          VARCHAR(60),
    bank_account_no    VARCHAR(64),
    bank_account_name  VARCHAR(180),
    qr_payload_or_url  TEXT,
    is_primary_account BOOLEAN NOT NULL DEFAULT TRUE,
    status             VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                       CHECK (status IN ('ACTIVE', 'STANDBY', 'INACTIVE')),
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_accounts_branch ON branch_payment_accounts (branch_code, status);

-- ----------------------------------------------------------------------------
-- 5. ตารางปฏิทินฤดูกาลและ OPEX รายเดือน (Branch Seasonality & OPEX Schedules)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branch_opex_schedules (
    schedule_id              BIGSERIAL PRIMARY KEY,
    shop_code                VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code              VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    month_no                 INTEGER NOT NULL CHECK (month_no BETWEEN 1 AND 12),
    month_label              VARCHAR(40) NOT NULL,
    season_type              VARCHAR(24) NOT NULL CHECK (season_type IN ('REGULAR', 'SUMMER', 'TERM_BREAK')),
    operating_days           INTEGER NOT NULL DEFAULT 22 CHECK (operating_days >= 0),
    daily_sales_target_thb   NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (daily_sales_target_thb >= 0),
    monthly_sales_target_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (monthly_sales_target_thb >= 0),
    rent_utilities_thb       NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (rent_utilities_thb >= 0),
    labor_thb                NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (labor_thb >= 0),
    cash_opex_thb            NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (cash_opex_thb >= 0),
    depreciation_thb         NUMERIC(12, 2) NOT NULL DEFAULT 1033.33 CHECK (depreciation_thb >= 0),
    total_opex_thb           NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_opex_thb >= 0),
    bep_monthly_thb          NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (bep_monthly_thb >= 0),
    bep_daily_thb            NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (bep_daily_thb >= 0),
    is_deleted               BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at               TIMESTAMPTZ,
    deleted_by               VARCHAR(100),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (branch_code, month_no)
);

-- ----------------------------------------------------------------------------
-- 6. ตารางผลการดำเนินงานและกระแสเงินสดรายเดือน
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS monthly_financial_actuals_and_cashflow (
    record_id                BIGSERIAL PRIMARY KEY,
    shop_code                VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code              VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    fiscal_year              INTEGER NOT NULL DEFAULT 2026,
    month_no                 INTEGER NOT NULL CHECK (month_no BETWEEN 1 AND 12),
    actual_revenue_thb       NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    actual_cogs_thb          NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    actual_gross_profit_thb  NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    actual_opex_thb          NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ebitda_thb               NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    ebit_thb                 NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    net_cashflow_thb         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    cumulative_cashflow_thb  NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    reserve_fund_balance_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    is_deleted               BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at               TIMESTAMPTZ,
    deleted_by               VARCHAR(100),
    created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. ตารางผู้ใช้งานและสิทธิ์ RBAC / Google Sign-In / PIN
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    user_id         BIGSERIAL PRIMARY KEY,
    user_code       VARCHAR(40) NOT NULL UNIQUE,
    shop_code       VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_scope    VARCHAR(32) NOT NULL DEFAULT 'ALL',
    full_name       VARCHAR(150) NOT NULL,
    email           VARCHAR(180),
    google_sub      VARCHAR(180),
    google_email    VARCHAR(180),
    password_hash   TEXT,
    pin_hash        TEXT,
    role_code       VARCHAR(32) NOT NULL DEFAULT 'CASHIER'
                    CHECK (role_code IN ('SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP')),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    force_logout_at TIMESTAMPTZ,
    last_login_at   TIMESTAMPTZ,
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    deleted_by      VARCHAR(100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_shop_code ON users (shop_code);
CREATE INDEX IF NOT EXISTS idx_users_role_code ON users (role_code);

CREATE TABLE IF NOT EXISTS user_branch_roles (
    user_branch_role_id BIGSERIAL PRIMARY KEY,
    shop_code           VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    user_code           VARCHAR(40) NOT NULL REFERENCES users(user_code),
    branch_code         VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    role_code           VARCHAR(32) NOT NULL
                        CHECK (role_code IN ('SUPER_ADMIN', 'OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP')),
    is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at          TIMESTAMPTZ,
    deleted_by          VARCHAR(100),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_code, branch_code)
);

-- ----------------------------------------------------------------------------
-- 8. ตารางบันทึกประวัติการเปลี่ยนแปลง (Audit Logs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id        BIGSERIAL PRIMARY KEY,
    shop_code       VARCHAR(40) NOT NULL,
    branch_code     VARCHAR(32),
    actor_user_code VARCHAR(60),
    actor_role_code VARCHAR(32),
    action_type     VARCHAR(80) NOT NULL,
    target_table    VARCHAR(100) NOT NULL,
    target_id       VARCHAR(100),
    before_data     JSONB,
    after_data      JSONB,
    ip_address      VARCHAR(64),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_shop_created ON audit_logs (shop_code, created_at DESC);

-- ----------------------------------------------------------------------------
-- 9. ตารางธีมและเทมเพลตพรีเซ็ต (Theme Presets — แก้ไข/บันทึกได้เฉพาะ OWNER)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS theme_presets (
    theme_preset_id    BIGSERIAL PRIMARY KEY,
    preset_code        VARCHAR(60) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code        VARCHAR(32) NOT NULL DEFAULT 'ALL',
    preset_name        VARCHAR(120) NOT NULL,
    theme_mode         VARCHAR(16) NOT NULL DEFAULT 'light' CHECK (theme_mode IN ('light', 'dark')),
    primary_set        VARCHAR(32) NOT NULL DEFAULT 'emerald',
    primary_token      VARCHAR(32) NOT NULL DEFAULT '--brand-400',
    primary_hex        VARCHAR(16) NOT NULL DEFAULT '#50C878',
    secondary_token    VARCHAR(32) NOT NULL DEFAULT '--cut-accent',
    secondary_hex      VARCHAR(16) NOT NULL DEFAULT '#DFB7A5',
    font_size_px       INTEGER NOT NULL DEFAULT 16 CHECK (font_size_px BETWEEN 12 AND 28),
    text_primary_hex   VARCHAR(16),
    text_secondary_hex VARCHAR(16),
    radius_card        VARCHAR(16) NOT NULL DEFAULT '14px',
    radius_elem        VARCHAR(16) NOT NULL DEFAULT '10px',
    shadow_mode        VARCHAR(16) NOT NULL DEFAULT 'soft' CHECK (shadow_mode IN ('soft', 'gentle', 'none')),
    depth_lift         INTEGER NOT NULL DEFAULT 4 CHECK (depth_lift BETWEEN 0 AND 12),
    is_active          BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by_owner   VARCHAR(60),
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 10. ตารางแคตตาล็อกวัตถุดิบและบรรจุภัณฑ์ (06_Ingredients_Catalog / ING-* & PKG-*)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ingredients_catalog (
    ingredient_id      BIGSERIAL PRIMARY KEY,
    item_code          VARCHAR(40) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    item_name          VARCHAR(200) NOT NULL,
    item_scope         VARCHAR(32) NOT NULL DEFAULT 'INGREDIENT'
                       CHECK (item_scope IN ('INGREDIENT', 'PACKAGING')),
    purchase_unit      VARCHAR(32) NOT NULL DEFAULT 'kg',
    purchase_cost_thb  NUMERIC(12, 4) NOT NULL DEFAULT 0.0000 CHECK (purchase_cost_thb >= 0),
    pack_to_recipe_qty NUMERIC(12, 4) NOT NULL DEFAULT 1000.0000 CHECK (pack_to_recipe_qty > 0),
    recipe_unit        VARCHAR(32) NOT NULL DEFAULT 'g',
    yield_percent      NUMERIC(6, 2) NOT NULL DEFAULT 100.00 CHECK (yield_percent > 0 AND yield_percent <= 100),
    image_url          TEXT,
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingredients_shop_scope ON ingredients_catalog (shop_code, item_scope);

-- ----------------------------------------------------------------------------
-- 11. ตารางรายการเมนูขายปลีก (04_Menu_Items / MNU-*)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS menu_items (
    menu_id            BIGSERIAL PRIMARY KEY,
    menu_code          VARCHAR(40) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    menu_name          VARCHAR(200) NOT NULL,
    category           VARCHAR(60) NOT NULL,
    container_type     VARCHAR(32) NOT NULL DEFAULT 'BOX'
                       CHECK (container_type IN ('BOX', 'CUP_BOTTLE', 'CUP', 'BOTTLE', 'NONE')),
    serving_unit       VARCHAR(32) NOT NULL DEFAULT 'กล่อง',
    pos_price_thb      NUMERIC(12, 2) NOT NULL DEFAULT 65.00 CHECK (pos_price_thb >= 0),
    delivery_price_thb NUMERIC(12, 2) NOT NULL DEFAULT 75.00 CHECK (delivery_price_thb >= 0),
    target_gp_percent  NUMERIC(6, 2) NOT NULL DEFAULT 49.47,
    image_url          TEXT,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_items_shop_cat ON menu_items (shop_code, category);

-- ----------------------------------------------------------------------------
-- 12. ตารางสูตรการผลิตมาตรฐาน (05_Recipe_BOM)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recipe_bom (
    bom_id        BIGSERIAL PRIMARY KEY,
    shop_code     VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    menu_code     VARCHAR(40) NOT NULL REFERENCES menu_items(menu_code),
    item_code     VARCHAR(40) NOT NULL REFERENCES ingredients_catalog(item_code),
    qty_per_unit  NUMERIC(12, 4) NOT NULL CHECK (qty_per_unit > 0),
    recipe_unit   VARCHAR(32) NOT NULL DEFAULT 'g',
    waste_percent NUMERIC(6, 2) NOT NULL DEFAULT 0.00 CHECK (waste_percent >= 0 AND waste_percent < 100),
    is_deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at    TIMESTAMPTZ,
    deleted_by    VARCHAR(100),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recipe_bom_menu_code ON recipe_bom (menu_code);

-- ----------------------------------------------------------------------------
-- 12.1 ตารางแพ็กเกจโปรโมชันสินค้า (จับคู่ลดราคา / 2 แถม 1)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_promo_packages (
    promo_pkg_id       BIGSERIAL PRIMARY KEY,
    promo_code         VARCHAR(40) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_scope       VARCHAR(32) NOT NULL DEFAULT 'ALL',
    promo_name         VARCHAR(180) NOT NULL,
    promo_type         VARCHAR(32) NOT NULL
                       CHECK (promo_type IN ('BUNDLE_DISCOUNT', 'BUY_X_GET_Y_FREE')),
    buy_qty            INTEGER NOT NULL DEFAULT 2 CHECK (buy_qty >= 1),
    free_qty           INTEGER NOT NULL DEFAULT 0 CHECK (free_qty >= 0),
    discount_type      VARCHAR(24) NOT NULL DEFAULT 'FIXED_AMOUNT'
                       CHECK (discount_type IN ('FIXED_AMOUNT', 'PERCENT', 'SET_PRICE', 'FREE_ITEM')),
    discount_value     NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_value >= 0),
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    start_date         DATE,
    end_date           DATE,
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_promo_package_items (
    promo_item_id      BIGSERIAL PRIMARY KEY,
    promo_code         VARCHAR(40) NOT NULL REFERENCES product_promo_packages(promo_code) ON DELETE CASCADE,
    menu_code          VARCHAR(40) NOT NULL REFERENCES menu_items(menu_code),
    role_in_promo      VARCHAR(24) NOT NULL DEFAULT 'REQUIRED'
                       CHECK (role_in_promo IN ('REQUIRED', 'ELIGIBLE_BUY', 'FREE_REWARD')),
    required_qty       INTEGER NOT NULL DEFAULT 1 CHECK (required_qty >= 1),
    deduct_bom_stock   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 13. ตารางสต็อกรายสาขาและการเคลื่อนไหวสต็อก (Branch Inventory & Movements)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS branch_inventory (
    inventory_id       BIGSERIAL PRIMARY KEY,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code        VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    item_code          VARCHAR(40) NOT NULL REFERENCES ingredients_catalog(item_code),
    on_hand_recipe_qty NUMERIC(14, 4) NOT NULL DEFAULT 0.0000,
    reorder_point_qty  NUMERIC(14, 4) NOT NULL DEFAULT 0.0000,
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (branch_code, item_code)
);

CREATE TABLE IF NOT EXISTS stock_movements (
    movement_id     BIGSERIAL PRIMARY KEY,
    shop_code       VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code     VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    item_code       VARCHAR(40) NOT NULL REFERENCES ingredients_catalog(item_code),
    movement_type   VARCHAR(32) NOT NULL
                    CHECK (movement_type IN ('PURCHASE_IN', 'SALE_DEDUCT', 'TRANSFER_IN', 'TRANSFER_OUT', 'WASTE_ADJ', 'PKG_DEDUCT', 'PROMO_FREE_DEDUCT')),
    qty_delta       NUMERIC(14, 4) NOT NULL,
    reference_code  VARCHAR(80),
    note            TEXT,
    actor_user_code VARCHAR(60),
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    deleted_by      VARCHAR(100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 14. ตารางสมาชิก คะแนน และแพ็กเกจข้ามสาขา (Members, Points & Packages)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS members (
    member_id       BIGSERIAL PRIMARY KEY,
    member_code     VARCHAR(40) NOT NULL UNIQUE,
    shop_code       VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    full_name       VARCHAR(150) NOT NULL,
    phone           VARCHAR(32) NOT NULL,
    line_user_id    VARCHAR(120),
    tier_code       VARCHAR(32) NOT NULL DEFAULT 'MEMBER',
    points_balance  INTEGER NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
    total_spend_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_spend_thb >= 0),
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    deleted_by      VARCHAR(100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_members_phone ON members (shop_code, phone);

CREATE TABLE IF NOT EXISTS point_ledger (
    ledger_id      BIGSERIAL PRIMARY KEY,
    shop_code      VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code    VARCHAR(32),
    member_code    VARCHAR(40) NOT NULL REFERENCES members(member_code),
    entry_type     VARCHAR(24) NOT NULL CHECK (entry_type IN ('EARN', 'REDEEM', 'ADJUST')),
    points_delta   INTEGER NOT NULL,
    promo_cost_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (promo_cost_thb >= 0),
    reference_code VARCHAR(80),
    note           TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS packages_master (
    package_id         BIGSERIAL PRIMARY KEY,
    package_code       VARCHAR(40) NOT NULL UNIQUE,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    package_name       VARCHAR(160) NOT NULL,
    price_thb          NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (price_thb >= 0),
    discount_value_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_value_thb >= 0),
    total_credits      INTEGER NOT NULL DEFAULT 1 CHECK (total_credits >= 1),
    valid_days         INTEGER NOT NULL DEFAULT 90 CHECK (valid_days >= 1),
    cross_branch_valid BOOLEAN NOT NULL DEFAULT TRUE,
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS member_packages (
    member_pkg_id     BIGSERIAL PRIMARY KEY,
    shop_code         VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    member_code       VARCHAR(40) NOT NULL REFERENCES members(member_code),
    package_code      VARCHAR(40) NOT NULL REFERENCES packages_master(package_code),
    remaining_credits INTEGER NOT NULL DEFAULT 0 CHECK (remaining_credits >= 0),
    expires_at        TIMESTAMPTZ,
    status            VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                      CHECK (status IN ('ACTIVE', 'USED_UP', 'EXPIRED', 'CANCELLED')),
    is_deleted        BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at        TIMESTAMPTZ,
    deleted_by        VARCHAR(100),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS package_usage_logs (
    usage_id      BIGSERIAL PRIMARY KEY,
    shop_code     VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code   VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    member_pkg_id BIGINT NOT NULL REFERENCES member_packages(member_pkg_id),
    credits_used  INTEGER NOT NULL DEFAULT 1 CHECK (credits_used >= 1),
    order_code    VARCHAR(60),
    used_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 15. ตารางตรวจสอบตะกร้าและคำสั่งซื้อก่อนยืนยัน (10_Customer_Order_Review)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customer_order_reviews (
    review_id      BIGSERIAL PRIMARY KEY,
    review_code    VARCHAR(50) NOT NULL UNIQUE,
    shop_code      VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code    VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    member_code    VARCHAR(40),
    customer_name  VARCHAR(150),
    payment_method VARCHAR(32) NOT NULL DEFAULT 'PROMPTPAY_TRANSFER'
                   CHECK (payment_method IN ('PROMPTPAY_TRANSFER', 'CASH', 'PACKAGE_PASS')),
    pkg_promo_code VARCHAR(40),
    subtotal_thb   NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal_thb >= 0),
    discount_thb   NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_thb >= 0),
    pkg_promo_thb  NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (pkg_promo_thb >= 0),
    net_total_thb  NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (net_total_thb >= 0),
    status         VARCHAR(24) NOT NULL DEFAULT 'DRAFT'
                   CHECK (status IN ('DRAFT', 'CONFIRMED', 'CANCELLED')),
    confirmed_at   TIMESTAMPTZ,
    is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at     TIMESTAMPTZ,
    deleted_by     VARCHAR(100),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_order_review_items (
    review_item_id BIGSERIAL PRIMARY KEY,
    review_id      BIGINT NOT NULL REFERENCES customer_order_reviews(review_id) ON DELETE CASCADE,
    menu_code      VARCHAR(40) NOT NULL REFERENCES menu_items(menu_code),
    menu_name      VARCHAR(200) NOT NULL,
    serving_unit   VARCHAR(32) NOT NULL,
    unit_price_thb NUMERIC(12, 2) NOT NULL CHECK (unit_price_thb >= 0),
    order_qty      INTEGER NOT NULL DEFAULT 1 CHECK (order_qty >= 0),
    customer_note  TEXT,
    review_action  VARCHAR(20) NOT NULL DEFAULT 'KEEP'
                   CHECK (review_action IN ('KEEP', 'EDIT_QTY', 'REMOVE')),
    line_total_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (line_total_thb >= 0),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 16. ตารางกะ POS บิลคำสั่งซื้อ แจ้งเตือนโอนเงิน เดลิเวอรี และปิดกะ Z-Report
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pos_shifts (
    shift_id         BIGSERIAL PRIMARY KEY,
    shift_code       VARCHAR(50) NOT NULL UNIQUE,
    shop_code        VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code      VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    opened_by_user   VARCHAR(60) NOT NULL,
    closed_by_user   VARCHAR(60),
    opening_cash_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (opening_cash_thb >= 0),
    closing_cash_thb NUMERIC(12, 2) DEFAULT 0.00,
    status           VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    opened_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at        TIMESTAMPTZ,
    is_deleted       BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at       TIMESTAMPTZ,
    deleted_by       VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS pos_orders (
    order_id             BIGSERIAL PRIMARY KEY,
    order_code           VARCHAR(50) NOT NULL UNIQUE,
    shop_code            VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code          VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    shift_id             BIGINT REFERENCES pos_shifts(shift_id),
    member_code          VARCHAR(40),
    customer_name        VARCHAR(150) NOT NULL DEFAULT 'ลูกค้าทั่วไป',
    payment_method       VARCHAR(32) NOT NULL DEFAULT 'PROMPTPAY_TRANSFER'
                         CHECK (payment_method IN ('PROMPTPAY_TRANSFER', 'CASH', 'PACKAGE_PASS')),
    transfer_status      VARCHAR(28) NOT NULL DEFAULT 'PENDING_TRANSFER'
                         CHECK (transfer_status IN ('PENDING_TRANSFER', 'TRANSFER_RECEIVED', 'NOT_APPLICABLE')),
    transfer_ref_no      VARCHAR(64),
    transfer_received_at TIMESTAMPTZ,
    subtotal_thb         NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal_thb >= 0),
    discount_thb         NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_thb >= 0),
    pkg_promo_thb        NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (pkg_promo_thb >= 0),
    net_total_thb        NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (net_total_thb >= 0),
    order_status         VARCHAR(24) NOT NULL DEFAULT 'CONFIRMED'
                         CHECK (order_status IN ('CONFIRMED', 'VOIDED')),
    void_reason          TEXT,
    confirmed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_deleted           BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at           TIMESTAMPTZ,
    deleted_by           VARCHAR(100),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_orders_branch_time ON pos_orders (branch_code, confirmed_at DESC);

CREATE TABLE IF NOT EXISTS pos_order_items (
    order_item_id  BIGSERIAL PRIMARY KEY,
    order_id       BIGINT NOT NULL REFERENCES pos_orders(order_id) ON DELETE CASCADE,
    menu_code      VARCHAR(40) NOT NULL REFERENCES menu_items(menu_code),
    menu_name      VARCHAR(200) NOT NULL,
    serving_unit   VARCHAR(32) NOT NULL,
    unit_price_thb NUMERIC(12, 2) NOT NULL CHECK (unit_price_thb >= 0),
    qty            INTEGER NOT NULL CHECK (qty >= 1),
    customer_note  TEXT,
    line_total_thb NUMERIC(12, 2) NOT NULL CHECK (line_total_thb >= 0)
);

CREATE TABLE IF NOT EXISTS transfer_alert_logs (
    alert_id             BIGSERIAL PRIMARY KEY,
    shop_code            VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code          VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    order_code           VARCHAR(50),
    account_rule_id      VARCHAR(40),
    account_summary      VARCHAR(220) NOT NULL,
    transfer_ref_no      VARCHAR(64),
    amount_thb           NUMERIC(12, 2) NOT NULL CHECK (amount_thb >= 0),
    transfer_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sound_played         BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user      VARCHAR(60),
    is_deleted           BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at           TIMESTAMPTZ,
    deleted_by           VARCHAR(100),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transfer_alerts_branch_time ON transfer_alert_logs (branch_code, transfer_received_at DESC);

CREATE TABLE IF NOT EXISTS platform_fee_configs (
    fee_config_id   BIGSERIAL PRIMARY KEY,
    shop_code       VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    platform_code   VARCHAR(32) NOT NULL CHECK (platform_code IN ('LINEMAN', 'GRABFOOD', 'OTHER')),
    gp_rate_percent NUMERIC(6, 2) NOT NULL DEFAULT 30.00 CHECK (gp_rate_percent >= 0),
    vat_percent     NUMERIC(6, 2) NOT NULL DEFAULT 7.00 CHECK (vat_percent >= 0),
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    deleted_by      VARCHAR(100),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (shop_code, platform_code)
);

CREATE TABLE IF NOT EXISTS delivery_orders (
    delivery_order_id   BIGSERIAL PRIMARY KEY,
    external_order_code VARCHAR(80) NOT NULL,
    shop_code           VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code         VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    platform_code       VARCHAR(32) NOT NULL CHECK (platform_code IN ('LINEMAN', 'GRABFOOD', 'OTHER')),
    gross_sales_thb     NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (gross_sales_thb >= 0),
    gp_fee_thb          NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (gp_fee_thb >= 0),
    vat_on_fee_thb      NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (vat_on_fee_thb >= 0),
    net_payout_thb      NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    settlement_status   VARCHAR(24) NOT NULL DEFAULT 'PENDING'
                        CHECK (settlement_status IN ('PENDING', 'SETTLED', 'DISPUTED')),
    ordered_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at          TIMESTAMPTZ,
    deleted_by          VARCHAR(100),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shift_z_reports (
    z_report_id        BIGSERIAL PRIMARY KEY,
    z_report_code      VARCHAR(50) NOT NULL UNIQUE,
    shift_id           BIGINT NOT NULL REFERENCES pos_shifts(shift_id),
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code        VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    total_orders_count INTEGER NOT NULL DEFAULT 0,
    gross_sales_thb    NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    discount_total_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    net_sales_thb      NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    cash_sales_thb     NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    transfer_sales_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    package_redeem_thb NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    daily_target_thb   NUMERIC(12, 2) NOT NULL DEFAULT 11007.00,
    daily_bep_thb      NUMERIC(12, 2) NOT NULL DEFAULT 4964.26,
    generated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100)
);

-- ----------------------------------------------------------------------------
-- 17. ตารางเครื่องพิมพ์ 58 มม. (BT-58D), กฎตรวจสอบ VAL-01..39 และ Excel Sync
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS printer_configs (
    printer_id         BIGSERIAL PRIMARY KEY,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code        VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    printer_model      VARCHAR(120) NOT NULL DEFAULT 'EasyPrint Portable 58mm Bluetooth BT-58D',
    paper_width_mm     INTEGER NOT NULL DEFAULT 58,
    printable_width_mm NUMERIC(5, 2) NOT NULL DEFAULT 48.00,
    protocol_mode      VARCHAR(40) NOT NULL DEFAULT 'ESC_POS_BITMAP',
    connection_status  VARCHAR(24) NOT NULL DEFAULT 'READY',
    is_deleted         BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at         TIMESTAMPTZ,
    deleted_by         VARCHAR(100),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS print_jobs (
    print_job_id   BIGSERIAL PRIMARY KEY,
    shop_code      VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    branch_code    VARCHAR(32) NOT NULL REFERENCES branches(branch_code),
    doc_type       VARCHAR(32) NOT NULL
                   CHECK (doc_type IN ('POS_RECEIPT', 'DELIVERY_SLIP', 'Z_REPORT', 'ORDER_SUMMARY')),
    reference_code VARCHAR(80),
    payload_text   TEXT NOT NULL,
    status         VARCHAR(24) NOT NULL DEFAULT 'QUEUED'
                   CHECK (status IN ('QUEUED', 'PRINTED', 'FALLBACK_BROWSER', 'FAILED')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS import_validation_rules (
    rule_id        VARCHAR(16) PRIMARY KEY,
    severity       VARCHAR(16) NOT NULL CHECK (severity IN ('BLOCK', 'WARNING')),
    target_sheets  TEXT NOT NULL,
    rule_title     VARCHAR(180) NOT NULL,
    rule_condition TEXT NOT NULL,
    action_on_fail VARCHAR(40) NOT NULL,
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS excel_sync_jobs (
    sync_job_id        BIGSERIAL PRIMARY KEY,
    shop_code          VARCHAR(40) NOT NULL REFERENCES tenants(shop_code),
    direction          VARCHAR(16) NOT NULL CHECK (direction IN ('IMPORT', 'EXPORT', 'SYNC', 'BACKUP')),
    file_name          VARCHAR(255) NOT NULL,
    backup_file_path   TEXT,
    total_rows         INTEGER NOT NULL DEFAULT 0,
    block_errors_count INTEGER NOT NULL DEFAULT 0,
    warning_count      INTEGER NOT NULL DEFAULT 0,
    status             VARCHAR(24) NOT NULL DEFAULT 'COMPLETED',
    actor_user_code    VARCHAR(60),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- SEED DATA: ข้อมูลตั้งต้นตามสเปก DailyWell & BHouse
-- ============================================================================

INSERT INTO subscription_plans (
    plan_code, plan_name, monthly_price_thb, branches_quota, staff_quota,
    monthly_orders_quota, menu_skus_quota, bom_lines_quota, admin_only_assign, purge_exempt, description
) VALUES
    ('PLN-BHOUSE-ALL', 'แพลนพิเศษผู้ดูแลระบบ (BHouse & DailyWell All Access)', 0.00, 10, 50, 25000, 500, 2000, TRUE, TRUE, 'ADMIN_GRANTED_FREE / EXEMPT_ADMIN_PLAN สำหรับร้านค้าหลักที่ผู้ดูแลระบบกำหนด'),
    ('PLN-FREE', 'แพลนเริ่มต้น (Free)', 0.00, 1, 1, 250, 15, 100, FALSE, FALSE, 'ทดลองใช้งานพื้นฐาน'),
    ('PLN-BASIC', 'แพลนเบสิก (Basic)', 590.00, 1, 2, 500, 30, 250, FALSE, FALSE, 'เหมาะสำหรับร้านขนาดเริ่มต้น 1 สาขา'),
    ('PLN-STANDARD', 'แพลนมาตรฐาน (Standard)', 1290.00, 3, 10, 5000, 150, 800, FALSE, FALSE, 'เหมาะสำหรับร้านขยายสาขาและเดลิเวอรี'),
    ('PLN-PREMIUM', 'แพลนพรีเมียม (Premium)', 2490.00, 10, 50, 25000, 500, 2000, FALSE, FALSE, 'รองรับทุกฟีเจอร์เต็มรูปแบบ')
ON CONFLICT (plan_code) DO NOTHING;

INSERT INTO tenants (
    shop_code, shop_slug, shop_name, brand_name, status, plan_code, payment_status,
    target_gp_percent, target_avg_ticket_thb, last_login_at
) VALUES
    ('SHP-DAILYWELL', 'dailywell', 'Daily Well', 'Daily Well', 'ACTIVE', 'PLN-BHOUSE-ALL', 'ADMIN_GRANTED_FREE', 49.47, 65.00, NOW()),
    ('SHP-BHOUSE', 'bhouse', 'Bestie''s house คาเฟ่ไอติมโฮมเมด', 'BHouse', 'ACTIVE', 'PLN-BHOUSE-ALL', 'ADMIN_GRANTED_FREE', 49.47, 65.00, NOW())
ON CONFLICT (shop_code) DO NOTHING;

INSERT INTO branches (
    branch_code, shop_code, branch_name, address, phone, open_time, close_time,
    season_type, operating_days_per_month, daily_sales_target_thb,
    capex_standard_thb, capex_budget_thb, monthly_depreciation_thb
) VALUES
    ('BR-01', 'SHP-BHOUSE', 'สาขา 1 อ.เมืองสุพรรณบุรี', '86 ม.4 สนามชัย อ.เมือง จ.สุพรรณบุรี 72000', '082-921-9912', '10:00:00', '18:30:00', 'REGULAR', 22, 11007.00, 102000.00, 37000.00, 1033.33),
    ('BR-02', 'SHP-DAILYWELL', 'สาขา 2 ม.เกษตร กำแพงแสน', 'มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน', '082-921-9912', '10:00:00', '18:30:00', 'REGULAR', 22, 11007.00, 102000.00, 37000.00, 1033.33)
ON CONFLICT (branch_code) DO NOTHING;

INSERT INTO branch_payment_accounts (
    account_rule_id, shop_code, branch_code, branch_name, promptpay_type,
    promptpay_id, bank_name, bank_account_no, bank_account_name, is_primary_account, status
) VALUES
    ('PAY-BR01-01', 'SHP-BHOUSE', 'BR-01', 'สาขา 1 อ.เมืองสุพรรณบุรี', 'PHONE', '0829219912', 'KBANK', '000-0-00000-1', 'Daily Well / Bestie''s house', TRUE, 'ACTIVE'),
    ('PAY-BR02-01', 'SHP-DAILYWELL', 'BR-02', 'สาขา 2 ม.เกษตร กำแพงแสน', 'PHONE', '0829219912', 'SCB', '000-0-00000-2', 'Daily Well / Bestie''s house', TRUE, 'ACTIVE')
ON CONFLICT (account_rule_id) DO NOTHING;

INSERT INTO branch_opex_schedules (
    shop_code, branch_code, month_no, month_label, season_type, operating_days,
    daily_sales_target_thb, monthly_sales_target_thb, rent_utilities_thb, labor_thb,
    cash_opex_thb, depreciation_thb, total_opex_thb, bep_monthly_thb, bep_daily_thb
)
SELECT
    b.shop_code,
    b.branch_code,
    m.month_no,
    m.month_label,
    m.season_type,
    m.operating_days,
    m.daily_sales_target_thb,
    m.monthly_sales_target_thb,
    m.rent_utilities_thb,
    m.labor_thb,
    m.cash_opex_thb,
    1033.33,
    m.cash_opex_thb + 1033.33,
    m.bep_monthly_thb,
    m.bep_daily_thb
FROM branches b
CROSS JOIN (
    VALUES
        (1,  'มกราคม',   'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (2,  'กุมภาพันธ์', 'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (3,  'มีนาคม',    'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (4,  'เมษายน',    'SUMMER',     20,  3522.24,  70444.80, 18000.00, 15000.00, 33000.00,  68789.10, 3439.46),
        (5,  'พฤษภาคม',   'SUMMER',     20,  3522.24,  70444.80, 18000.00, 15000.00, 33000.00,  68789.10, 3439.46),
        (6,  'มิถุนายน',   'TERM_BREAK',  0,     0.00,      0.00, 16000.00,     0.00, 16000.00,      0.00,    0.00),
        (7,  'กรกฎาคม',   'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (8,  'สิงหาคม',    'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (9,  'กันยายน',   'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (10, 'ตุลาคม',    'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26),
        (11, 'พฤศจิกายน', 'TERM_BREAK',  0,     0.00,      0.00, 16000.00,     0.00, 16000.00,      0.00,    0.00),
        (12, 'ธันวาคม',   'REGULAR',    22, 11007.00, 242154.00, 20000.00, 33000.00, 53000.00, 109213.65, 4964.26)
) AS m(
    month_no, month_label, season_type, operating_days,
    daily_sales_target_thb, monthly_sales_target_thb, rent_utilities_thb, labor_thb,
    cash_opex_thb, bep_monthly_thb, bep_daily_thb
)
ON CONFLICT (branch_code, month_no) DO NOTHING;

INSERT INTO users (
    user_code, shop_code, branch_scope, full_name, email, role_code, is_active, last_login_at
) VALUES
    ('USR-SUPER-01', 'SHP-DAILYWELL', 'ALL', 'System Super Admin', 'superadmin@dailywell.app', 'SUPER_ADMIN', TRUE, NOW()),
    ('USR-OWNER-01', 'SHP-DAILYWELL', 'ALL', 'DailyWell Owner', 'owner@dailywell.app', 'OWNER', TRUE, NOW()),
    ('USR-MGR-01',   'SHP-DAILYWELL', 'BR-02', 'Branch Manager BR-02', 'manager@dailywell.app', 'MANAGER', TRUE, NOW()),
    ('USR-CASH-01',  'SHP-DAILYWELL', 'BR-02', 'Front Cashier BR-02', 'cashier@dailywell.app', 'CASHIER', TRUE, NOW())
ON CONFLICT (user_code) DO NOTHING;

INSERT INTO theme_presets (
    preset_code, shop_code, branch_code, preset_name, theme_mode, primary_set,
    primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
    radius_card, radius_elem, shadow_mode, depth_lift, is_active, updated_by_owner
) VALUES
    ('THM-DW-DEFAULT', 'SHP-DAILYWELL', 'ALL', 'DailyWell Emerald Default', 'light', 'emerald', '--brand-400', '#50C878', '--cut-accent', '#DFB7A5', 16, '14px', '10px', 'soft', 4, TRUE, 'USR-OWNER-01'),
    ('THM-BH-WARM',    'SHP-BHOUSE',    'ALL', 'BHouse Warm Minimalism',    'light', 'bhouse',  '--brand-400', '#B97A82', '--cut-accent', '#DFB7A5', 16, '14px', '10px', 'soft', 4, TRUE, 'USR-OWNER-01')
ON CONFLICT (preset_code) DO NOTHING;

INSERT INTO ingredients_catalog (
    item_code, shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
    pack_to_recipe_qty, recipe_unit, yield_percent, image_url
) VALUES
    ('ING-001', 'SHP-DAILYWELL', 'ผักสลัดกรีนโอ๊ค/เรดโอ๊ค', 'INGREDIENT', 'kg', 120.0000, 1000.0000, 'g', 90.00, 'https://cdn.dailywell.app/ingredients/ing-001-oakleaf.webp'),
    ('PKG-001', 'SHP-DAILYWELL', 'กล่องอาหารรักษ์โลกไซส์ M', 'PACKAGING', 'pack', 150.0000, 50.0000, 'box', 100.00, 'https://cdn.dailywell.app/packaging/pkg-001-box-m.webp')
ON CONFLICT (item_code) DO NOTHING;

INSERT INTO menu_items (
    menu_code, shop_code, menu_name, category, container_type, serving_unit,
    pos_price_thb, delivery_price_thb, target_gp_percent, image_url
) VALUES
    ('MNU-001', 'SHP-DAILYWELL', 'สลัดบาร์ชุดเริ่มต้น', 'SALAD_BAR', 'BOX', 'กล่อง', 65.00, 79.00, 49.47, 'https://cdn.dailywell.app/menus/mnu-001-salad-box.webp'),
    ('MNU-014', 'SHP-DAILYWELL', 'น้ำสลัดซีซาร์โฮมเมด', 'DRESSING_DIP', 'CUP_BOTTLE', 'ขวด', 59.00, 69.00, 49.47, 'https://cdn.dailywell.app/menus/mnu-014-caesar-bottle.webp'),
    ('MNU-021', 'SHP-BHOUSE',    'ไอศกรีมโฮมเมดรสเสาวรส', 'ICE_CREAM', 'CUP_BOTTLE', 'แก้ว', 50.00, 60.00, 49.47, 'https://cdn.dailywell.app/menus/mnu-021-passion-cup.webp')
ON CONFLICT (menu_code) DO NOTHING;

INSERT INTO product_promo_packages (
    promo_code, shop_code, branch_scope, promo_name, promo_type,
    buy_qty, free_qty, discount_type, discount_value, is_active
) VALUES
    ('PRM-PAIR-01', 'SHP-DAILYWELL', 'ALL', 'จับคู่สลัดบาร์ + น้ำสลัด ลด 15 บาท', 'BUNDLE_DISCOUNT', 2, 0, 'FIXED_AMOUNT', 15.00, TRUE),
    ('PRM-2GET1-01', 'SHP-BHOUSE', 'ALL', 'ไอศกรีมโฮมเมด ซื้อ 2 แถม 1', 'BUY_X_GET_Y_FREE', 2, 1, 'FREE_ITEM', 0.00, TRUE)
ON CONFLICT (promo_code) DO NOTHING;

INSERT INTO product_promo_package_items (
    promo_code, menu_code, role_in_promo, required_qty, deduct_bom_stock
) VALUES
    ('PRM-PAIR-01', 'MNU-001', 'REQUIRED', 1, TRUE),
    ('PRM-PAIR-01', 'MNU-014', 'REQUIRED', 1, TRUE),
    ('PRM-2GET1-01', 'MNU-021', 'ELIGIBLE_BUY', 2, TRUE),
    ('PRM-2GET1-01', 'MNU-021', 'FREE_REWARD', 1, TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO import_validation_rules (rule_id, severity, target_sheets, rule_title, rule_condition, action_on_fail) VALUES
    ('VAL-01', 'BLOCK',   '02..07', 'รหัสหลักซ้ำกัน', 'ห้ามรหัสหลักซ้ำภายในชีตเดียวกัน', 'REJECT_IMPORT'),
    ('VAL-02', 'BLOCK',   '03..06', 'ความสัมพันธ์ Foreign Key', 'รหัสอ้างอิงต้องมีอยู่จริงในชีตต้นทาง', 'REJECT_ROW'),
    ('VAL-03', 'BLOCK',   '02..08', 'คอลัมน์บังคับ (Required)', 'คอลัมน์บังคับห้ามเป็นค่าว่าง', 'REJECT_ROW'),
    ('VAL-04', 'BLOCK',   '02..08', 'โหมดการนำเข้า (import_action)', 'ต้องเป็น UPSERT, INSERT_ONLY, UPDATE_ONLY หรือ SKIP', 'REJECT_ROW'),
    ('VAL-05', 'BLOCK',   '04..06', 'ราคาขายและต้นทุน', 'ราคาขายและต้นทุนต้องไม่ติดลบ (>= 0)', 'REJECT_ROW'),
    ('VAL-06', 'BLOCK',   '05',     'ปริมาณสูตร BOM', 'ปริมาณวัตถุดิบหรือบรรจุภัณฑ์ต่อหน่วยต้องมากกว่า 0', 'REJECT_ROW'),
    ('VAL-07', 'BLOCK',   '06',     'ค่า %Yield วัตถุดิบ', '% Yield ต้องอยู่ระหว่าง 1% ถึง 100%', 'REJECT_ROW'),
    ('VAL-08', 'WARNING', '04',     'เกณฑ์กำไรขั้นต้น (%GP)', 'แจ้งเตือนเมื่อ % GP ต่ำกว่าเกณฑ์มาตรฐาน 49.47%', 'WARN_CONTINUE'),
    ('VAL-09', 'BLOCK',   '07',     'บทบาทผู้ใช้งาน (role_code)', 'บทบาทต้องอยู่ในรายการที่ระบบกำหนด', 'REJECT_ROW'),
    ('VAL-10', 'BLOCK',   '02..08', 'สิทธิ์จัดการข้ามร้านค้า', 'จัดการข้ามหลายร้านค้าได้เฉพาะ SUPER_ADMIN', 'REJECT_IMPORT'),
    ('VAL-11', 'WARNING', '04,08',  'โควตาจำนวนเมนู SKU', 'แจ้งเตือนเมื่อจำนวน SKU ใกล้เต็มหรือเกินโควตาแพลน', 'WARN_CONTINUE'),
    ('VAL-12', 'WARNING', '05,08',  'โควตาบรรทัดสูตร BOM', 'แจ้งเตือนเมื่อจำนวนบรรทัด BOM ใกล้เต็มหรือเกินโควตาแพลน', 'WARN_CONTINUE'),
    ('VAL-13', 'BLOCK',   '08',     'จำนวนพนักงานใช้งาน', 'staff_used ต้องเป็นจำนวนเต็ม >= 0', 'REJECT_ROW'),
    ('VAL-14', 'BLOCK',   '08',     'โควตาพนักงาน', 'staff_used ห้ามเกิน staff_quota ของแพลน', 'REJECT_IMPORT'),
    ('VAL-15', 'WARNING', '08',     'แจ้งเตือนโควตาพนักงาน 80%', 'แจ้งเตือนเมื่อใช้โควตาพนักงาน >= 80%', 'WARN_CONTINUE'),
    ('VAL-16', 'BLOCK',   '08',     'จำนวนสาขาใช้งาน', 'branches_used ต้องเป็นจำนวนเต็ม >= 1', 'REJECT_ROW'),
    ('VAL-17', 'BLOCK',   '08',     'โควตาจำนวนสาขา', 'branches_used ห้ามเกิน branches_quota ของแพลน', 'REJECT_IMPORT'),
    ('VAL-18', 'WARNING', '08',     'แจ้งเตือนสาขาเต็มโควตา', 'แจ้งเตือนเมื่อ branches_used เท่ากับ branches_quota', 'WARN_CONTINUE'),
    ('VAL-19', 'BLOCK',   '08',     'บิลรายเดือนใช้งาน', 'monthly_orders_used ต้องเป็นจำนวนเต็ม >= 0', 'REJECT_ROW'),
    ('VAL-20', 'BLOCK',   '08',     'โควตาบิลรายเดือน', 'monthly_orders_used ห้ามเกิน monthly_orders_quota', 'REJECT_IMPORT'),
    ('VAL-21', 'WARNING', '08',     'แจ้งเตือนบิลรายเดือน 85%', 'แจ้งเตือนเมื่อใช้บิลรายเดือน >= 85%', 'WARN_CONTINUE'),
    ('VAL-22', 'BLOCK',   '08',     'ช่วงวันที่เริ่มต้นและหมดอายุ', 'expiry_date ต้องมากกว่าหรือเท่ากับ subscription_start_date', 'REJECT_ROW'),
    ('VAL-23', 'BLOCK',   '08',     'วันหมดอายุล่วงเลย', 'บล็อกการนำเข้าเมื่อวันหมดอายุล่วงเลย (ยกเว้น PLN-BHOUSE-ALL)', 'REJECT_IMPORT'),
    ('VAL-24', 'WARNING', '08',     'แจ้งเตือนใกล้หมดอายุ <= 14 วัน', 'แจ้งเตือนเมื่อเหลือวันใช้งาน 0 ถึง 14 วัน', 'WARN_CONTINUE'),
    ('VAL-25', 'BLOCK',   '02,08',  'สถานะชำระเงิน', 'payment_status ต้องอยู่ในสถานะที่รองรับ', 'REJECT_ROW'),
    ('VAL-26', 'BLOCK',   '02,08',  'เงื่อนไข ADMIN_GRANTED_FREE', 'ADMIN_GRANTED_FREE ใช้ได้เฉพาะกับ PLN-BHOUSE-ALL', 'REJECT_IMPORT'),
    ('VAL-27', 'BLOCK',   '02,08',  'สถานะค้างชำระหรือหมดอายุ', 'บล็อกเมื่อสถานะเป็น PAST_DUE หรือ EXPIRED', 'REJECT_IMPORT'),
    ('VAL-28', 'WARNING', '08',     'สถานะรอชำระเงิน (PENDING)', 'แจ้งเตือนให้ติดตามการชำระเงินเมื่อสถานะ PENDING', 'WARN_CONTINUE'),
    ('VAL-29', 'BLOCK',   '02,08',  'รหัสแพลน (plan_code)', 'plan_code ต้องอยู่ในแพลนที่ระบบกำหนด', 'REJECT_ROW'),
    ('VAL-30', 'BLOCK',   '02,08',  'สิทธิ์กำหนดแพลน PLN-BHOUSE-ALL', 'กำหนดหรือเปลี่ยนเป็น PLN-BHOUSE-ALL ได้เฉพาะผู้ดูแลระบบ', 'REJECT_IMPORT'),
    ('VAL-31', 'WARNING', '02,08',  'เปลี่ยนแพลนที่โควตาลดลง', 'แจ้งเตือนเมื่อโควตาแพลนใหม่ต่ำกว่าการใช้งานปัจจุบัน', 'WARN_CONTINUE'),
    ('VAL-32', 'BLOCK',   '02..08', 'การลบใช้ Soft Delete เป็นหลัก', 'บังคับใช้ Soft Delete (is_deleted) เป็นค่าเริ่มต้น', 'REJECT_ROW'),
    ('VAL-33', 'BLOCK',   '02..08', 'สิทธิ์การลบถาวร (Hard Delete)', 'การลบถาวรทำได้เฉพาะ SUPER_ADMIN เท่านั้น', 'REJECT_IMPORT'),
    ('VAL-34', 'BLOCK',   '04,06',  'รูปภาพต้องเป็น Path URL', 'image_url ต้องระบุเป็น Path URL เท่านั้น', 'REJECT_ROW'),
    ('VAL-35', 'BLOCK',   '04,06',  'ห้ามแนบหรืออัปโหลดไฟล์รูปภาพ', 'ปฏิเสธการส่งไฟล์รูปภาพอัปโหลดหรือตัวอักษรควบคุม', 'REJECT_ROW'),
    ('VAL-36', 'WARNING', '04,06',  'ความครบถ้วนของ image_url', 'แจ้งเตือนเมื่อยังไม่ได้ระบุ Path URL รูปภาพ', 'WARN_CONTINUE'),
    ('VAL-37', 'BLOCK',   '02..08', 'วันเวลาลบ (deleted_at)', 'เมื่อ is_deleted = TRUE ต้องระบุ deleted_at', 'REJECT_ROW'),
    ('VAL-38', 'WARNING', '02..08', 'แจ้งเตือนรายการที่ทำ Soft Delete', 'แจ้งเตือนก่อนนำเข้าเมื่อมีแถวที่ is_deleted = TRUE', 'WARN_CONTINUE'),
    ('VAL-39', 'BLOCK',   '02..08', 'ผู้ทำรายการลบ (deleted_by)', 'เมื่อ is_deleted = TRUE ต้องระบุ deleted_by', 'REJECT_ROW')
ON CONFLICT (rule_id) DO NOTHING;

COMMIT;