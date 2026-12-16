import type { Order, Product } from "../../shared/schemas";

export interface GateResult {
  ok: boolean;
  blockingLineIds: string[];
}

export interface OrderWithGate {
  order: Order;
  gate: GateResult;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly blockingLineIds?: string[],
  ) {
    super(message);
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === "string" ? data.error : `Request failed (${res.status})`;
    const blockingLineIds = Array.isArray(data.blockingLineIds)
      ? (data.blockingLineIds as string[])
      : undefined;
    throw new ApiError(res.status, message, blockingLineIds);
  }
  return data as T;
}

export async function fetchCatalog(): Promise<Product[]> {
  const res = await fetch("/api/catalog");
  return parseJson<Product[]>(res);
}

export async function uploadOrderImage(file: File): Promise<OrderWithGate> {
  const form = new FormData();
  form.append("image", file);

  const createRes = await fetch("/api/orders", {
    method: "POST",
    body: form,
  });
  const order = await parseJson<Order>(createRes);

  const gateRes = await fetch(`/api/orders/${encodeURIComponent(order.orderId)}`);
  return parseJson<OrderWithGate>(gateRes);
}

export async function editOrderLine(
  orderId: string,
  lineId: string,
  payload: { productId: string; variantId: string; qty: number },
): Promise<OrderWithGate> {
  const res = await fetch(
    `/api/orders/${encodeURIComponent(orderId)}/lines/${encodeURIComponent(lineId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return parseJson<OrderWithGate>(res);
}

export async function deleteOrderLine(
  orderId: string,
  lineId: string,
): Promise<OrderWithGate> {
  const res = await fetch(
    `/api/orders/${encodeURIComponent(orderId)}/lines/${encodeURIComponent(lineId)}`,
    {
      method: "DELETE",
    },
  );
  return parseJson<OrderWithGate>(res);
}

export async function confirmOrder(orderId: string): Promise<OrderWithGate> {
  const res = await fetch(
    `/api/orders/${encodeURIComponent(orderId)}/confirm`,
    {
      method: "POST",
    },
  );
  return parseJson<OrderWithGate>(res);
}
