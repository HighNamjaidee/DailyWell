import { DeliveryCalculator } from './delivery-calculator.js';

describe('DeliveryCalculator', () => {
  it('calculates GP fee, VAT and net payout', () => {
    expect(DeliveryCalculator.calculate(1000, 30, 7)).toEqual({
      gp_fee_thb: 300,
      vat_on_fee_thb: 21,
      net_payout_thb: 679,
    });
  });

  it('rejects negative values', () => {
    expect(() => DeliveryCalculator.calculate(-1)).toThrow('must be non-negative');
  });
});
