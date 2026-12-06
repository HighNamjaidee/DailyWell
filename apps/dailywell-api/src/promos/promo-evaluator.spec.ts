import { PromoEvaluator, PromoPackage } from './promo-evaluator.js';

describe('PromoEvaluator', () => {
  it('calculates fixed bundle discount', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-PAIR-01', promoName: 'Pair', promoType: 'BUNDLE_DISCOUNT',
      buyQty: 2, freeQty: 0, discountType: 'FIXED_AMOUNT', discountValue: 15,
      items: [
        { menuCode: 'MNU-SALAD', role: 'REQUIRED', requiredQty: 1 },
        { menuCode: 'MNU-DRESSING', role: 'REQUIRED', requiredQty: 1 },
      ],
    };

    expect(PromoEvaluator.evaluate([
      { menuCode: 'MNU-SALAD', quantity: 1, unitPrice: 65 },
      { menuCode: 'MNU-DRESSING', quantity: 1, unitPrice: 59 },
    ], promo)?.discount).toBe(15);
  });

  it('calculates buy 2 get 1 free using lowest cart item', () => {
    const promo: PromoPackage = {
      promoCode: 'PRM-2GET1-01', promoName: '2 get 1', promoType: 'BUY_X_GET_Y_FREE',
      buyQty: 2, freeQty: 1, discountType: 'FREE_ITEM', discountValue: 0, items: [],
    };

    const result = PromoEvaluator.evaluate([
      { menuCode: 'MNU-ICE-01', quantity: 2, unitPrice: 50 },
      { menuCode: 'MNU-ICE-02', quantity: 1, unitPrice: 40 },
    ], promo);

    expect(result?.freeLines[0].menuCode).toBe('MNU-ICE-02');
    expect(result?.discount).toBe(0);
    expect(result?.freeLines[0].quantity).toBe(1);
  });

  it('prevents net total below zero', () => {
    expect(PromoEvaluator.capNet(10, 15)).toBe(0);
  });
});
