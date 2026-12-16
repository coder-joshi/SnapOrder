import type { Order } from "../../shared/schemas.ts";

export class OrderStore {
  private readonly orders = new Map<string, Order>();
  private readonly imageHashToOrderId = new Map<string, string>();

  get(orderId: string): Order | undefined {
    return this.orders.get(orderId);
  }

  set(order: Order): void {
    this.orders.set(order.orderId, order);
  }

  getByImageHash(imageHash: string): Order | undefined {
    const orderId = this.imageHashToOrderId.get(imageHash);
    return orderId ? this.orders.get(orderId) : undefined;
  }

  setWithImageHash(order: Order, imageHash: string): void {
    this.orders.set(order.orderId, order);
    this.imageHashToOrderId.set(imageHash, order.orderId);
  }
}
