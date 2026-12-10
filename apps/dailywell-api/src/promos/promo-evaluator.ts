export interface CartLine {
  menuId: string;
  quantity: number;
  unitPrice: number;
  category?: string;
}

export interface PromoItem {
  menuId: string | null;
  role: 'REQUIRED' | 'ELIGIBLE_BUY' | 'FREE_REWARD';
  requiredQty: number;
  slotIndex?: number;
  scopeType?: 'PRODUCT' | 'CATEGORY';
  categoryName?: string | null;
  isCharged?: boolean;
}

export interface PromoPackage {
  promoCode: string;
  promoName: string;
  promoType: 'BUNDLE_DISCOUNT' | 'BUY_X_GET_Y_FREE';
  buyQty: number;
  freeQty: number;
  discountType: 'FIXED_AMOUNT' | 'PERCENT' | 'SET_PRICE' | 'FREE_ITEM';
  discountValue: number;
  pricingMode?: 'LEGACY' | 'FIXED_BUNDLE' | 'SELECTIVE_SLOTS';
  fixedBundlePrice?: number | null;
  items: PromoItem[];
}

export interface PromoEvaluation {
  promoCode: string;
  promoName: string;
  discount: number;
  freeLines: Array<{ menuId: string; quantity: number; unitPrice: number; includedInCart?: boolean }>;
}

export class PromoEvaluator {
  static evaluate(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    if (promo.pricingMode === 'FIXED_BUNDLE' || promo.pricingMode === 'SELECTIVE_SLOTS') {
      return this.evaluateSlots(cart, promo);
    }
    if (promo.promoType === 'BUNDLE_DISCOUNT') {
      return this.evaluateBundle(cart, promo);
    }
    return this.evaluateBuyGetFree(cart, promo);
  }

  private static evaluateSlots(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    const remaining = cart.map((line) => line.quantity);
    const matches: Array<{ menuId: string; unitPrice: number; isCharged: boolean }> = [];
    const slots = [...promo.items].sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0));
    if (!slots.length) return null;

    for (const slot of slots) {
      for (let unit = 0; unit < slot.requiredQty; unit += 1) {
        const index = cart.findIndex((line, candidateIndex) => {
          if (remaining[candidateIndex] <= 0) return false;
          if (slot.scopeType === 'CATEGORY') {
            return Boolean(slot.categoryName) && line.category === slot.categoryName;
          }
          return Boolean(slot.menuId) && line.menuId === slot.menuId;
        });
        if (index < 0) return null;
        remaining[index] -= 1;
        matches.push({
          menuId: cart[index].menuId,
          unitPrice: cart[index].unitPrice,
          isCharged: slot.isCharged ?? slot.role !== 'FREE_REWARD',
        });
      }
    }

    if (promo.pricingMode === 'FIXED_BUNDLE') {
      const regularPrice = matches.reduce((total, item) => total + item.unitPrice, 0);
      const discount = Math.round((Math.max(0, regularPrice - Number(promo.fixedBundlePrice ?? promo.discountValue)) + Number.EPSILON) * 100) / 100;
      return discount > 0
        ? { promoCode: promo.promoCode, promoName: promo.promoName, discount, freeLines: [] }
        : null;
    }

    const freeByMenu = new Map<string, { quantity: number; unitPrice: number }>();
    for (const item of matches) {
      if (item.isCharged) continue;
      const current = freeByMenu.get(item.menuId) ?? { quantity: 0, unitPrice: item.unitPrice };
      current.quantity += 1;
      freeByMenu.set(item.menuId, current);
    }
    const freeLines = [...freeByMenu].map(([menuId, item]) => ({
      menuId, quantity: item.quantity, unitPrice: item.unitPrice, includedInCart: true,
    }));
    const discount = freeLines.reduce((total, item) => total + item.quantity * item.unitPrice, 0);
    return freeLines.length
      ? { promoCode: promo.promoCode, promoName: promo.promoName, discount, freeLines }
      : null;
  }

  private static quantityOf(cart: CartLine[], menuId: string) {
    return cart
      .filter((line) => line.menuId === menuId)
      .reduce((total, line) => total + line.quantity, 0);
  }

  private static evaluateBundle(cart: CartLine[], promo: PromoPackage): PromoEvaluation | null {
    const required = promo.items.filter(
      (item): item is PromoItem & { menuId: string } => item.role === 'REQUIRED' && Boolean(item.menuId),
    );
    if (!required.length) return null;

    const eligible = required.every((item) => this.quantityOf(cart, item.menuId) >= item.requiredQty);
    if (!eligible) return null;

    const matchedTotal = required.reduce((total, item) => {
      const line = cart.find((candidate) => candidate.menuId === item.menuId);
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
    const buyItems = promo.items.filter(
      (item): item is PromoItem & { menuId: string } => item.role === 'ELIGIBLE_BUY' && Boolean(item.menuId),
    );
    const rewardItems = promo.items.filter(
      (item): item is PromoItem & { menuId: string } => item.role === 'FREE_REWARD' && Boolean(item.menuId),
    );

    const eligibleLines = buyItems.length
      ? cart.filter((line) => buyItems.some((item) => item.menuId === line.menuId))
      : cart;

    const boughtQuantity = eligibleLines.reduce((total, line) => total + line.quantity, 0);
    if (boughtQuantity < promo.buyQty) return null;

    const freeSets = Math.floor(boughtQuantity / promo.buyQty);
    const freeQuantity = freeSets * promo.freeQty;
    if (freeQuantity <= 0) return null;

    const rewardLines = rewardItems.length
      ? rewardItems
          .map((item) => {
            const cartLine = cart.find((line) => line.menuId === item.menuId);
            return cartLine
              ? { menuId: item.menuId, quantity: freeQuantity, unitPrice: cartLine.unitPrice }
              : { menuId: item.menuId, quantity: freeQuantity, unitPrice: 0 };
          })
          .slice(0, 1)
      : eligibleLines
          .map((line) => ({ menuId: line.menuId, quantity: 0, unitPrice: line.unitPrice }))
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
