"use client";

import { useEffect, useMemo } from "react";

export default function CartDrawer({
  open,
  cart,
  total,
  user,
  onClose,
  onUpdateQty,
  onPlaceOrder,
  onRequireLogin,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const items = useMemo(
    () => (Array.isArray(cart) ? cart : cart?.items || []),
    [cart]
  );

  const computedTotal = useMemo(() => {
    const propTotal = Number(total);
    if (Number.isFinite(propTotal) && propTotal > 0) return propTotal;
    return items.reduce(
      (sum, item) => sum + Number(item?.price || 0) * Number(item?.qty || 1),
      0
    );
  }, [total, items]);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(1, Number(item?.qty || 1)), 0),
    [items]
  );

  if (!open) return null;

  const restaurantName = !Array.isArray(cart) ? cart?.restaurantName : "";

  function handlePlaceOrderClick() {
    const hasToken =
      typeof window !== "undefined" && Boolean(localStorage.getItem("twiggy_token"));
    if (!user && !hasToken && typeof onRequireLogin === "function") {
      onClose?.();
      onRequireLogin();
      return;
    }
    onPlaceOrder?.();
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
    >
      <div className="relative flex h-full w-full max-w-md flex-col bg-white p-5 text-slate-950 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cart"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm font-black text-slate-900 hover:bg-slate-200"
        >
          ✕
        </button>

        <div className="flex items-center gap-2 pr-10">
          <h2 className="text-xl font-black">Cart</h2>
          {itemCount > 0 && (
            <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-extrabold text-orange-700">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
          )}
        </div>
        {restaurantName && (
          <p className="text-xs font-semibold text-slate-600">From {restaurantName}</p>
        )}

        <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto">
          {items.length === 0 ? (
            <p className="text-sm font-medium text-slate-600">Your cart is empty.</p>
          ) : (
            items.map((item, idx) => {
              const id = item.key || item._id || item.id || item.name || `item-${idx}`;
              const qty = Math.max(1, Number(item.qty || 1));
              const price = Number(item.price || 0);
              return (
                <div
                  key={`${id}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-950">{item.name}</p>
                    <p className="text-xs font-semibold text-slate-600">
                      ₹{price} each · ₹{price * qty}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateQty?.(id, -1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      className="h-7 w-7 rounded-lg border border-slate-300 font-bold hover:bg-slate-100"
                    >
                      -
                    </button>
                    <span className="min-w-5 text-center text-sm font-bold">{qty}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty?.(id, 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      className="h-7 w-7 rounded-lg border border-slate-300 font-bold hover:bg-slate-100"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between text-base font-black">
            <span>Total</span>
            <span>₹{computedTotal}</span>
          </div>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handlePlaceOrderClick}
            className="mt-3 w-full rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-40"
          >
            Place Order
          </button>
        </div>
      </div>
    </div>
  );
}
