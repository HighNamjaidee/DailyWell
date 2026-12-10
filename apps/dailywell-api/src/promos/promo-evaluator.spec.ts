import { PromoEvaluator, PromoPackage } from './promo-evaluator.js';

describe('PromoEvaluator', () => {
  it('calculates fixed bundle discount', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-PAIR-01', promoName: 'Pair', promoType: 'BUNDLE_DISCOUNT',
      buyQty: 2, freeQty: 0, discountType: 'FIXED_AMOUNT', discountValue: 15,
      items: [
        { menuId: 'MNU-SALAD', role: 'REQUIRED', requiredQty: 1 },
        { menuId: 'MNU-DRESSING', role: 'REQUIRED', requiredQty: 1 },
      ],
    };

    expect(PromoEvaluator.evaluate([
      { menuId: 'MNU-SALAD', quantity: 1, unitPrice: 65 },
      { menuId: 'MNU-DRESSING', quantity: 1, unitPrice: 59 },
    ], promo)?.discount).toBe(15);
  });

  it('calculates buy 2 get 1 free using lowest cart item', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-2GET1-01', promoName: '2 get 1', promoType: 'BUY_X_GET_Y_FREE',
      buyQty: 2, freeQty: 1, discountType: 'FREE_ITEM', discountValue: 0, items: [],
    };

    const result = PromoEvaluator.evaluate([
      { menuId: 'MNU-ICE-01', quantity: 2, unitPrice: 50 },
      { menuId: 'MNU-ICE-02', quantity: 1, unitPrice: 40 },
    ], promo);

    expect(result?.freeLines[0].menuId).toBe('MNU-ICE-02');
    expect(result?.discount).toBe(0);
    expect(result?.freeLines[0].quantity).toBe(1);
  });

  it('matches category slots and calculates a fixed bundle price', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-001', promoName: 'Three cups',
      promoType: 'BUNDLE_DISCOUNT', pricingMode: 'FIXED_BUNDLE',
      fixedBundlePrice: 99, buyQty: 3, freeQty: 0,
      discountType: 'SET_PRICE', discountValue: 99,
      items: [
        { menuId: null, role: 'REQUIRED', requiredQty: 1, slotIndex: 0, scopeType: 'CATEGORY', categoryName: 'Ice cream' },
        { menuId: '2', role: 'REQUIRED', requiredQty: 1, slotIndex: 1, scopeType: 'PRODUCT', isCharged: true },
      ],
    };

    expect(PromoEvaluator.evaluate([
      { menuId: '1', quantity: 1, unitPrice: 50, category: 'Ice cream' },
      { menuId: '2', quantity: 1, unitPrice: 50, category: 'Ice cream' },
    ], promo)?.discount).toBe(1);
  });

  it('marks selective free slots as cart items to zero-price without adding duplicates', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-002', promoName: '2 charged + 1 free',
      promoType: 'BUY_X_GET_Y_FREE', pricingMode: 'SELECTIVE_SLOTS',
      buyQty: 2, freeQty: 1, discountType: 'FREE_ITEM', discountValue: 0,
      items: [
        { menuId: '1', role: 'ELIGIBLE_BUY', requiredQty: 1, slotIndex: 0, scopeType: 'PRODUCT', isCharged: true },
        { menuId: '1', role: 'ELIGIBLE_BUY', requiredQty: 1, slotIndex: 1, scopeType: 'PRODUCT', isCharged: true },
        { menuId: '1', role: 'FREE_REWARD', requiredQty: 1, slotIndex: 2, scopeType: 'PRODUCT', isCharged: false },
      ],
    };

    expect(PromoEvaluator.evaluate([
      { menuId: '1', quantity: 3, unitPrice: 50 },
    ], promo)).toMatchObject({
      discount: 50,
      freeLines: [{ menuId: '1', quantity: 1, unitPrice: 50, includedInCart: true }],
    });
  });

  it('prevents net total below zero', () => {
    expect(PromoEvaluator.capNet(10, 15)).toBe(0);
  });
});
