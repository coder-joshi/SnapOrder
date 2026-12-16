import type { Order } from "../../shared/schemas.js";

export class OrderStore {
  private readonly orders = new Map<string, Order>();

  get(orderId: string): Order | undefined {
    return this.orders.get(orderId);
  }

  set(order: Order): void {
    this.orders.set(order.orderId, order);
  }
}
