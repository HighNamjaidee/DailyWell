export interface CartLine {
  menuCode: string;
  quantity: number;
  unitPrice: number;
}

export interface PromoPackage {
  promoCode: string;
  promoName: string;
  promoType: 'BUNDLE_DISCOUNT' | 'BUY_X_GET_Y_FREE';
  buyQty: number;
  freeQty: number;
  discountType: 'FIXED_AMOUNT' | 'PERCENT' | 'SET_PRICE' | 'FREE_ITEM';
  discountValue: number;
  items: Array<{ menuCode: string; role: 'REQUIRED' | 'ELIGIBLE_BUY' | 'FREE_REWARD'; requiredQty: number }>;
}

export interface PromoEvaluation {
  promoCode: string;
  promoName: string;
  discount: number;
  freeLines: Array<{ menuCode: string; quantity: number; unitPrice: number }>;
}

export class PromoEvaluator {
  static evaluate(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    if (promo.promoType === 'BUNDLE_DISCOUNT') {
      return this.evaluateBundle(cart, promo);
    }
    return this.evaluateBuyGetFree(cart, promo);
  }

  private static quantityOf(cart: CartLine[], menuCode: string) {
    return cart
      .filter((line) => line.menuCode === menuCode)
      .reduce((total, line) => total + line.quantity, 0);
  }

  private static evaluateBundle(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    const required = promo.items.filter((item) => item.role === 'REQUIRED');
    if (!required.length) return null;

    const eligible = required.every((item) => this.quantityOf(cart, item.menuCode) >= item.requiredQty);
    if (!eligible) return null;

    const matchedTotal = required.reduce((total, item) => {
      const line = cart.find((candidate) => candidate.menuCode === item.menuCode);
      return total + (line?.unitPrice ?? 0) * item.requiredQty;
    }, 0);

    let discount = 0;
    if (promo.discountType === 'FIXED_AMOUNT') {
      discount = promo.discountValue;
    } else if (promo.discountType === 'PERCENT') {
      discount = matchedTotal * (promo.discountValue / 100);
    } else if (promo.discountType === 'SET_PRICE') {
      discount = Math.max(0, matchedTotal - promo.discountValue);
    }

    discount = Math.round((discount + Number.EPSILON) * 100) / 100;
    return discount > 0
      ? { promoCode: promo.promoCode, promoName: promo.promoName, discount, freeLines: [] }
      : null;
  }

  private static evaluateBuyGetFree(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    const buyItems = promo.items.filter((item) => item.role === 'ELIGIBLE_BUY');
    const rewardItems = promo.items.filter((item) => item.role === 'FREE_REWARD');

    const eligibleLines = buyItems.length
      ? cart.filter((line) => buyItems.some((item) => item.menuCode === line.menuCode))
      : cart;

    const boughtQuantity = eligibleLines.reduce((total, line) => total + line.quantity, 0);
    if (boughtQuantity < promo.buyQty) return null;

    const freeSets = Math.floor(boughtQuantity / promo.buyQty);
    const freeQuantity = freeSets * promo.freeQty;
    if (freeQuantity <= 0) return null;

    const rewardLines = rewardItems.length
      ? rewardItems
          .map((item) => {
            const cartLine = cart.find((line) => line.menuCode === item.menuCode);
            return cartLine
              ? { menuCode: item.menuCode, quantity: freeQuantity, unitPrice: cartLine.unitPrice }
              : { menuCode: item.menuCode, quantity: freeQuantity, unitPrice: 0 };
          })
          .slice(0, 1)
      : eligibleLines
          .map((line) => ({ menuCode: line.menuCode, quantity: 0, unitPrice: line.unitPrice }))
          .sort((a, b) => a.unitPrice - b.unitPrice)
          .slice(0, 1)
          .map((line) => ({ ...line, quantity: freeQuantity }));

    return {
      promoCode: promo.promoCode,
      promoName: promo.promoName,
      discount: 0,
      freeLines: rewardLines.filter((line) => line.quantity > 0),
    };
  }

  static capNet(subtotal: number, discount: number) {
    return Math.max(0, Math.round((subtotal - discount + Number.EPSILON) * 100) / 100);
  }
}
