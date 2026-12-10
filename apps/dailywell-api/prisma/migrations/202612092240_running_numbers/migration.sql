CREATE TABLE IF NOT EXISTS dailywell.running_number_sequences (
    shop_code VARCHAR(40) NOT NULL REFERENCES dailywell.tenants(shop_code),
    entity_type VARCHAR(16) NOT NULL
        CHECK (entity_type IN ('branch', 'promotion', 'order', 'employee')),
    last_number NUMERIC NOT NULL DEFAULT 0 CHECK (last_number >= 0),
    PRIMARY KEY (shop_code, entity_type)
);

INSERT INTO dailywell.running_number_sequences (shop_code, entity_type, last_number)
SELECT shop_code, 'branch', MAX(SUBSTRING(branch_code FROM '^BR-([0-9]{1,29})$')::NUMERIC)
FROM dailywell.branches
WHERE branch_code ~ '^BR-[0-9]{1,29}$'
GROUP BY shop_code
ON CONFLICT (shop_code, entity_type) DO UPDATE
SET last_number = GREATEST(
    dailywell.running_number_sequences.last_number,
    EXCLUDED.last_number
);

INSERT INTO dailywell.running_number_sequences (shop_code, entity_type, last_number)
SELECT shop_code, 'promotion', MAX(SUBSTRING(promo_code FROM '^PROMO-([0-9]{1,34})$')::NUMERIC)
FROM dailywell.product_promo_packages
WHERE promo_code ~ '^PROMO-[0-9]{1,34}$'
GROUP BY shop_code
ON CONFLICT (shop_code, entity_type) DO UPDATE
SET last_number = GREATEST(
    dailywell.running_number_sequences.last_number,
    EXCLUDED.last_number
);

INSERT INTO dailywell.running_number_sequences (shop_code, entity_type, last_number)
SELECT shop_code, 'order', MAX(SUBSTRING(order_code FROM '^ORD-([0-9]{1,46})$')::NUMERIC)
FROM dailywell.pos_orders
WHERE order_code ~ '^ORD-[0-9]{1,46}$'
GROUP BY shop_code
ON CONFLICT (shop_code, entity_type) DO UPDATE
SET last_number = GREATEST(
    dailywell.running_number_sequences.last_number,
    EXCLUDED.last_number
);

INSERT INTO dailywell.running_number_sequences (shop_code, entity_type, last_number)
SELECT shop_code, 'employee', MAX(SUBSTRING(user_code FROM '^EMP-([0-9]{1,36})$')::NUMERIC)
FROM dailywell.users
WHERE shop_code IS NOT NULL AND user_code ~ '^EMP-[0-9]{1,36}$'
GROUP BY shop_code
ON CONFLICT (shop_code, entity_type) DO UPDATE
SET last_number = GREATEST(
    dailywell.running_number_sequences.last_number,
    EXCLUDED.last_number
);
