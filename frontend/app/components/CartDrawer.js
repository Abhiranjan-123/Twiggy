"use client";

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "twiggy_active_order";

export default function CartDrawer({
  open,
  api,
  token,
  cart,
  total,
  user,
  defaultAddress = "Patna, Bihar, India",
  onClose,
  onUpdateQty,
  onPlaceOrder,
  onOrderPlaced,
  onRequireLogin,
}) {
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !placing) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, placing, onClose]);

  const items = useMemo(
    () => (Array.isArray(cart) ? cart : cart?.items || []),
    [cart]
  );

  const computedTotal = useMemo(() => {
    const propTotal = Number(total);
    if (Number.isFinite(propTotal) && propTotal > 0) return propTotal;
    return items.reduce(
      (sum, item) => sum + Number(item?.price || 0) * Math.max(1, Number(item?.qty || 1)),
      0
    );
  }, [total, items]);

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + Math.max(1, Number(item?.qty || 1)), 0),
    [items]
  );

  if (!open) return null;

  const restaurantId =
    !Array.isArray(cart) && cart?.restaurantId
      ? cart.restaurantId
      : items[0]?.restaurantId || "";
  const restaurantName =
    !Array.isArray(cart) && cart?.restaurantName
      ? cart.restaurantName
      : items[0]?.restaurantName || "";

  async function handlePlaceOrderClick() {
    if (items.length === 0 || placing) return;
    setError("");

    const authToken =
      token || (typeof window !== "undefined" ? localStorage.getItem("twiggy_token") : "");

    if (!user && !authToken && typeof onRequireLogin === "function") {
      onClose?.();
      onRequireLogin();
      return;
    }

    // Agar parent ne custom onPlaceOrder (e.g. CheckoutModal) diya hai to wahi chalao
    if (typeof onPlaceOrder === "function" && !onOrderPlaced) {
      onPlaceOrder();
      return;
    }

    const baseApi = String(
      api || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
    ).replace(/\/+$/, "");

    setPlacing(true);
    try {
      const res = await fetch(`${baseApi}/api/orders`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          restaurantId,
          restaurantName,
          address: (user?.address || defaultAddress || "Patna, Bihar, India").trim(),
          paymentMethod: "COD",
          items,
          cart: items,
          total: computedTotal,
          source: "web",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || `Order failed (${res.status})`);
      }

      const raw = data.order || data;
      const etaMinutes = Number(raw?.etaMinutes ?? 28);
      const placedAt = Date.now();
      const order = {
        ...raw,
        id: raw?.id || raw?._id || `ORD-${placedAt}`,
        orderId: raw?.orderId || raw?.id || `ORD-${placedAt}`,
        restaurantName: raw?.restaurantName || restaurantName,
        address: raw?.address || defaultAddress,
        status: raw?.status || "PLACED",
        total: Number(raw?.total ?? computedTotal),
        etaMinutes,
        placedAt,
        expiresAt: raw?.expiresAt || placedAt + etaMinutes * 60 * 1000,
      };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
      } catch {}

      onOrderPlaced?.(order);
      onClose?.();
    } catch (err) {
      setError(err?.message || "Could not place order.");
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !placing) onClose?.();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        justifyContent: "flex-end",
        background: "rgba(0,0,0,0.55)",
      }}
    >
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          width: "100%",
          maxWidth: 430,
          height: "100%",
          background: "#ffffff",
          color: "#0f172a",
          padding: 20,
          boxShadow: "-12px 0 40px rgba(0,0,0,0.28)",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close cart"
          style={{
            position: "absolute",
            right: 16,
            top: 16,
            width: 34,
            height: 34,
            borderRadius: 999,
            border: "none",
            background: "#f1f5f9",
            color: "#0f172a",
            fontWeight: 900,
            cursor: "pointer",
          }}
        >
          ✕
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 40 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Cart</h2>
          {itemCount > 0 && (
            <span
              style={{
                background: "#ffedd5",
                color: "#c2410c",
                borderRadius: 999,
                padding: "2px 10px",
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
          )}
        </div>

        {restaurantName && (
          <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 600, color: "#475569" }}>
            From {restaurantName}
          </p>
        )}

        <div
          style={{
            marginTop: 16,
            flex: 1,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {items.length === 0 ? (
            <p style={{ fontSize: 14, color: "#64748b", fontWeight: 500 }}>
              Your cart is empty.
            </p>
          ) : (
            items.map((item, idx) => {
              const id = item.key || item._id || item.id || item.name || `item-${idx}`;
              const qty = Math.max(1, Number(item.qty || 1));
              const price = Number(item.price || 0);
              return (
                <div
                  key={`${id}-${idx}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    border: "1px solid #e2e8f0",
                    borderRadius: 14,
                    padding: 12,
                    background: "#ffffff",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 14,
                        fontWeight: 800,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.name}
                    </p>
                    <p style={{ margin: "3px 0 0", fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                      ₹{price} each · <strong>₹{price * qty}</strong>
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => onUpdateQty?.(id, -1)}
                      aria-label={`Decrease quantity of ${item.name}`}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        fontWeight: 900,
                        cursor: "pointer",
                      }}
                    >
                      -
                    </button>
                    <span style={{ minWidth: 20, textAlign: "center", fontSize: 13, fontWeight: 900 }}>
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty?.(id, 1)}
                      aria-label={`Increase quantity of ${item.name}`}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        border: "none",
                        background: "#ea580c",
                        color: "#ffffff",
                        fontWeight: 900,
                        cursor: "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {error && (
          <div
            style={{
              marginTop: 10,
              background: "#fef2f2",
              color: "#b91c1c",
              border: "1px solid #fecaca",
              borderRadius: 10,
              padding: "8px 12px",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 16, marginTop: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 16,
              fontWeight: 900,
            }}
          >
            <span>Total</span>
            <span>₹{computedTotal}</span>
          </div>
          <button
            type="button"
            disabled={items.length === 0 || placing}
            onClick={handlePlaceOrderClick}
            style={{
              marginTop: 12,
              width: "100%",
              border: "none",
              borderRadius: 12,
              background: "#059669",
              color: "#ffffff",
              padding: "12px 16px",
              fontSize: 14,
              fontWeight: 900,
              cursor: items.length === 0 || placing ? "not-allowed" : "pointer",
              opacity: items.length === 0 || placing ? 0.45 : 1,
            }}
          >
            {placing ? "Placing Order..." : "Place Order"}
          </button>
        </div>
      </div>
    </div>
  );
}
