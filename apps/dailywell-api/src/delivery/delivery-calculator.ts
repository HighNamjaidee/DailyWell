export class DeliveryCalculator {
  static calculate(grossSales: number, gpRatePercent = 30, vatPercent = 7) {
    if (grossSales < 0 || gpRatePercent < 0 || vatPercent < 0) {
      throw new Error('Delivery values must be non-negative');
    }

    const gpFee = grossSales * gpRatePercent / 100;
    const vatOnFee = gpFee * vatPercent / 100;
    const netPayout = grossSales - gpFee - vatOnFee;

    return {
      gp_fee_thb: this.round(gpFee),
      vat_on_fee_thb: this.round(vatOnFee),
      net_payout_thb: this.round(netPayout),
    };
  }

  private static round(value: number) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
