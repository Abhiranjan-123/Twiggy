"use client";

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "twiggy_active_order";

const ORDER_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const DISH_FALLBACKS = [
  "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=800&q=80",
  "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=800&q=80",
  "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
  "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80",
  "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=800&q=80",
  "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
];

function getDishKey(dish, index = 0) {
  const raw =
    dish?.externalId ||
    dish?.dishId ||
    dish?._id ||
    dish?.id ||
    `${dish?.name || "dish"}-${dish?.price ?? ""}-${dish?.diet || ""}`;
  return String(raw || `dish-${index}`).trim();
}

function dedupeDishes(list = []) {
  const seen = new Map();
  for (let i = 0; i < list.length; i += 1) {
    const d = list[i];
    if (!d) continue;
    const key = getDishKey(d, i);
    if (!seen.has(key)) seen.set(key, d);
  }
  return Array.from(seen.values());
}

function getDishImage(dish, index) {
  if (dish?.image && typeof dish.image === "string" && dish.image.trim()) {
    return dish.image.trim();
  }
  const name = (dish?.name || "").toLowerCase();
  if (
    name.includes("dosa") ||
    name.includes("idli") ||
    name.includes("vada") ||
    name.includes("upma")
  ) {
    return DISH_FALLBACKS[0];
  }
  if (name.includes("biryani") || name.includes("rice")) return DISH_FALLBACKS[2];
  if (name.includes("burger")) return DISH_FALLBACKS[3];
  if (name.includes("pizza")) return DISH_FALLBACKS[4];
  return DISH_FALLBACKS[index % DISH_FALLBACKS.length];
}

function isNonVegDish(dish) {
  const diet = String(dish?.diet || "").toLowerCase();
  return dish?.isVeg === false || diet === "nonveg" || diet === "non-veg";
}

function formatStage(status) {
  return String(status || "PLACED").replaceAll("_", " ");
}

export default function RestaurantMenuModal({
  restaurant,
  api,
  token,
  defaultAddress = "Patna, Bihar, India",
  onClose,
  onAddDish,
  onOrderPlaced,
}) {
  const [dishes, setDishes] = useState([]);
  const [query, setQuery] = useState("");
  const [dietFilter, setDietFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Cart & drawer state inside modal
  const [view, setView] = useState("menu"); // "menu" | "cart"
  const [cartMap, setCartMap] = useState({});
  const [address, setAddress] = useState(defaultAddress);
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [liveOrder, setLiveOrder] = useState(null);

  const baseApi = String(
    api || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
  ).replace(/\/+$/, "");

  useEffect(() => {
    if (!restaurant) return;
    const controller = new AbortController();
    let active = true;

    setDishes([]);
    setQuery("");
    setDietFilter("all");
    setView("menu");
    setOrderError("");
    setError("");
    setLoading(true);

    const id = restaurant.externalId || restaurant.id || restaurant._id;

    fetch(`${baseApi}/api/restaurants/${encodeURIComponent(id)}/menu`, {
      signal: controller.signal,
      credentials: "include",
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(`Menu request failed (${r.status})`);
        return r.json();
      })
      .then((d) => {
        if (!active) return;
        const raw = Array.isArray(d?.dishes) ? d.dishes : Array.isArray(d?.menu) ? d.menu : [];
        setDishes(dedupeDishes(raw));
      })
      .catch((err) => {
        if (!active || err?.name === "AbortError") return;
        setDishes([]);
        setError(err?.message || "Failed to load menu");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [restaurant, baseApi]);

  // Restore live order if still active
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      const status = String(saved?.status || "").toUpperCase();
      if (saved && status !== "DELIVERED" && status !== "CANCELLED") {
        if (!saved.expiresAt || saved.expiresAt > Date.now()) {
          setLiveOrder(saved);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!restaurant) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [restaurant, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      const nameMatch = !q || String(d?.name || "").toLowerCase().includes(q);
      if (!nameMatch) return false;
      if (dietFilter === "veg") return !isNonVegDish(d);
      if (dietFilter === "nonveg") return isNonVegDish(d);
      if (dietFilter === "jain") return Boolean(d?.isJain);
      return true;
    });
  }, [dishes, query, dietFilter]);

  const columns = useMemo(() => {
    const cols = [];
    for (let i = 0; i < filtered.length; i += 5) {
      cols.push(filtered.slice(i, i + 5));
    }
    return cols;
  }, [filtered]);

  const cartItems = useMemo(() => Object.values(cartMap), [cartMap]);
  const cartCount = useMemo(
    () => cartItems.reduce((sum, i) => sum + Math.max(1, Number(i.qty || 1)), 0),
    [cartItems]
  );
  const cartTotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, i) => sum + Number(i.price || 0) * Math.max(1, Number(i.qty || 1)),
        0
      ),
    [cartItems]
  );

  if (!restaurant) return null;

  const restaurantId = restaurant.externalId || restaurant.id || restaurant._id || "";

  function addDish(dish, index = 0) {
    const key = getDishKey(dish, index);
    const price = Number(dish?.price ?? dish?.amount ?? 120);
    const imgSrc = getDishImage(dish, index);

    setCartMap((prev) => {
      const curr = prev[key];
      if (curr) {
        return { ...prev, [key]: { ...curr, qty: curr.qty + 1 } };
      }
      return {
        ...prev,
        [key]: {
          key,
          dishId: dish?.dishId || dish?.id || dish?._id || key,
          externalId: dish?.externalId || dish?.dishId || key,
          name: dish?.name || "Dish",
          price: Number.isFinite(price) && price > 0 ? price : 120,
          image: imgSrc,
          restaurantId,
          restaurantName: restaurant.name,
          qty: 1,
        },
      };
    });

    onAddDish?.(restaurant, dish);
  }

  function updateQty(key, delta) {
    setCartMap((prev) => {
      const curr = prev[key];
      if (!curr) return prev;
      const nextQty = curr.qty + delta;
      if (nextQty <= 0) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: { ...curr, qty: nextQty } };
    });
  }

  async function handlePlaceOrder() {
    if (cartItems.length === 0 || placing) return;
    setPlacing(true);
    setOrderError("");

    const authToken =
      token || (typeof window !== "undefined" ? localStorage.getItem("twiggy_token") : "");

    const payload = {
      restaurantId,
      restaurantName: restaurant.name,
      address: (address || defaultAddress || "Patna, Bihar, India").trim(),
      paymentMethod: "COD",
      items: cartItems,
      cart: cartItems,
      total: cartTotal,
      source: "web",
    };

    try {
      const res = await fetch(`${baseApi}/api/orders`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(payload),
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
        restaurantName: raw?.restaurantName || restaurant.name,
        address: raw?.address || payload.address,
        status: raw?.status || "PLACED",
        total: Number(raw?.total ?? cartTotal),
        etaMinutes,
        placedAt,
        expiresAt: raw?.expiresAt || placedAt + etaMinutes * 60 * 1000,
      };

      setLiveOrder(order);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
      } catch {}

      setCartMap({});
      setView("menu");
      onOrderPlaced?.(order);
    } catch (err) {
      setOrderError(err?.message || "Could not place order.");
    } finally {
      setPlacing(false);
    }
  }

  const stageIdx = Math.max(
    0,
    ORDER_STAGES.indexOf(String(liveOrder?.status || "PLACED").toUpperCase())
  );

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.68)",
        padding: 14,
      }}
    >
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          width: "100%",
          maxWidth: 1120,
          maxHeight: "90vh",
          overflow: "hidden",
          borderRadius: 22,
          background: "#ffffff",
          color: "#0f172a",
          boxShadow: "0 28px 70px rgba(0,0,0,0.4)",
        }}
      >
        {/* Live Order Banner */}
        {liveOrder && (
          <div
            style={{
              background: "#059669",
              color: "#ffffff",
              padding: "10px 18px",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              borderBottom: "1px solid #34d399",
            }}
          >
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontSize: 12, fontWeight: 900 }}>
                🚴 Live Order #{liveOrder.orderId} · {formatStage(liveOrder.status)} · ~
                {liveOrder.etaMinutes} min
              </div>
              <div style={{ display: "flex", gap: 4, marginTop: 6, maxWidth: 380 }}>
                {ORDER_STAGES.map((st, idx) => (
                  <span
                    key={st}
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 999,
                      background: idx <= stageIdx ? "#ffffff" : "rgba(6,78,59,0.45)",
                    }}
                  />
                ))}
              </div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800 }}>
              ₹{liveOrder.total} · {liveOrder.address}
            </div>
          </div>
        )}

        {/* Header */}
        <div style={{ padding: "18px 22px", borderBottom: "1px solid #e2e8f0" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>{restaurant.name}</h2>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#475569", fontWeight: 600 }}>
                ★ {restaurant.rating ?? "4.3"} · {restaurant.etaMinutes ?? 30} min ·{" "}
                {filtered.length} dishes
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => setView(view === "cart" ? "menu" : "cart")}
                style={{
                  background: view === "cart" ? "#0f172a" : "#fff7ed",
                  color: view === "cart" ? "#ffffff" : "#c2410c",
                  border: "1px solid #fdba74",
                  borderRadius: 12,
                  padding: "8px 14px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {view === "cart" ? "← Menu" : `View Cart (${cartCount}) · ₹${cartTotal}`}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                style={{
                  width: 36,
                  height: 36,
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
            </div>
          </div>

          {view === "menu" && (
            <div
              style={{
                marginTop: 12,
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                alignItems: "center",
              }}
            >
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search inside this restaurant menu..."
                style={{
                  flex: 1,
                  minWidth: 220,
                  borderRadius: 12,
                  border: "1px solid #cbd5e1",
                  padding: "9px 14px",
                  fontSize: 13,
                  outline: "none",
                }}
              />
              <div style={{ display: "flex", gap: 6 }}>
                {[
                  { id: "all", label: "All" },
                  { id: "veg", label: "Veg" },
                  { id: "nonveg", label: "Non-Veg" },
                  { id: "jain", label: "Jain" },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setDietFilter(chip.id)}
                    style={{
                      borderRadius: 10,
                      border: "none",
                      padding: "7px 12px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      background: dietFilter === chip.id ? "#0f172a" : "#f1f5f9",
                      color: dietFilter === chip.id ? "#ffffff" : "#334155",
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
          {view === "cart" ? (
            <div style={{ maxWidth: 680, margin: "0 auto" }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 900 }}>
                Cart — {restaurant.name}
              </h3>

              {cartItems.length === 0 ? (
                <p style={{ fontSize: 14, color: "#64748b" }}>
                  Cart khali hai. Menu se dishes Add karo.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {cartItems.map((item) => (
                    <div
                      key={item.key}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: 12,
                        borderRadius: 14,
                        border: "1px solid #e2e8f0",
                        background: "#ffffff",
                      }}
                    >
                      <img
                        src={item.image || DISH_FALLBACKS[0]}
                        alt={item.name}
                        style={{
                          width: 68,
                          height: 60,
                          borderRadius: 10,
                          objectFit: "cover",
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 800 }}>{item.name}</div>
                        <div style={{ fontSize: 12, color: "#64748b" }}>
                          ₹{item.price} each · <strong>₹{item.price * item.qty}</strong>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => updateQty(item.key, -1)}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            border: "1px solid #cbd5e1",
                            background: "#f8fafc",
                            fontWeight: 900,
                            cursor: "pointer",
                          }}
                        >
                          -
                        </button>
                        <span style={{ minWidth: 20, textAlign: "center", fontWeight: 900 }}>
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.key, 1)}
                          style={{
                            width: 30,
                            height: 30,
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
                  ))}

                  <div style={{ marginTop: 8 }}>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                      Delivery Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      style={{
                        width: "100%",
                        borderRadius: 12,
                        border: "1px solid #cbd5e1",
                        padding: "10px 12px",
                        fontSize: 13,
                      }}
                    />
                  </div>

                  {orderError && (
                    <div
                      style={{
                        background: "#fef2f2",
                        color: "#b91c1c",
                        border: "1px solid #fecaca",
                        borderRadius: 12,
                        padding: "10px 12px",
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {orderError}
                    </div>
                  )}

                  <div
                    style={{
                      marginTop: 6,
                      padding: 14,
                      borderRadius: 14,
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>
                        Total Payable (COD)
                      </div>
                      <div style={{ fontSize: 20, fontWeight: 900 }}>₹{cartTotal}</div>
                    </div>
                    <button
                      type="button"
                      disabled={placing}
                      onClick={handlePlaceOrder}
                      style={{
                        background: "#059669",
                        color: "#ffffff",
                        border: "none",
                        borderRadius: 12,
                        padding: "12px 22px",
                        fontSize: 14,
                        fontWeight: 900,
                        cursor: "pointer",
                        opacity: placing ? 0.65 : 1,
                      }}
                    >
                      {placing ? "Placing Order..." : "Place Order"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : loading ? (
            <p style={{ fontSize: 14, color: "#475569", fontWeight: 600 }}>Loading menu...</p>
          ) : error ? (
            <p
              style={{
                background: "#fef2f2",
                color: "#b91c1c",
                border: "1px solid #fecaca",
                borderRadius: 12,
                padding: 12,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {error}
            </p>
          ) : columns.length === 0 ? (
            <p style={{ fontSize: 14, color: "#475569", fontWeight: 600 }}>
              No dishes match your filter.
            </p>
          ) : (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 16, minWidth: "max-content" }}>
              {columns.map((colDishes, colIdx) => (
                <div
                  key={`col-${colIdx}`}
                  style={{ width: 350, flexShrink: 0, display: "flex", flexDirection: "column", gap: 12 }}
                >
                  {colDishes.map((dish, rowIdx) => {
                    const globalIdx = colIdx * 5 + rowIdx;
                    const dishKey = getDishKey(dish, globalIdx);
                    const imgSrc = getDishImage(dish, globalIdx);
                    const nonVeg = isNonVegDish(dish);
                    const price = Number(dish?.price ?? dish?.amount ?? 120);
                    const qty = cartMap[dishKey]?.qty || 0;

                    return (
                      <div
                        key={dishKey}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: 12,
                          borderRadius: 14,
                          border: "1px solid #e2e8f0",
                          background: "#ffffff",
                          boxShadow: "0 2px 8px rgba(15,23,42,0.04)",
                        }}
                      >
                        <img
                          src={imgSrc}
                          alt={dish?.name || "Dish"}
                          loading="lazy"
                          onError={(e) => {
                            if (e.currentTarget.dataset.fallbackApplied) return;
                            e.currentTarget.dataset.fallbackApplied = "1";
                            e.currentTarget.src = DISH_FALLBACKS[globalIdx % DISH_FALLBACKS.length];
                          }}
                          style={{
                            width: 88,
                            height: 76,
                            borderRadius: 12,
                            objectFit: "cover",
                            background: "#f1f5f9",
                            flexShrink: 0,
                          }}
                        />

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: 999,
                                background: nonVeg ? "#dc2626" : "#059669",
                                flexShrink: 0,
                              }}
                            />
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
                              {dish?.name}
                            </p>
                          </div>
                          <p style={{ margin: "4px 0 0", fontSize: 14, fontWeight: 900 }}>
                            ₹{Number.isFinite(price) && price > 0 ? price : 120}
                          </p>
                          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                            {dish?.prepTime || 15} min{dish?.isJain ? " · Jain" : ""}
                          </p>
                        </div>

                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => addDish(dish, globalIdx)}
                            style={{
                              background: "#ea580c",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: 12,
                              padding: "9px 15px",
                              fontSize: 13,
                              fontWeight: 800,
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                          >
                            Add
                          </button>
                        ) : (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              background: "#fff7ed",
                              border: "1px solid #fdba74",
                              borderRadius: 12,
                              padding: "4px 7px",
                              flexShrink: 0,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateQty(dishKey, -1)}
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: 8,
                                border: "none",
                                background: "#fed7aa",
                                color: "#9a3412",
                                fontWeight: 900,
                                cursor: "pointer",
                              }}
                            >
                              -
                            </button>
                            <span style={{ minWidth: 16, textAlign: "center", fontSize: 13, fontWeight: 900 }}>
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(dishKey, 1)}
                              style={{
                                width: 26,
                                height: 26,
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
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Bottom View Cart Bar */}
        {cartCount > 0 && view === "menu" && (
          <div
            style={{
              background: "#0f172a",
              color: "#ffffff",
              padding: "12px 20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              borderTop: "1px solid #1e293b",
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 900 }}>
                {cartCount} {cartCount === 1 ? "item" : "items"} · ₹{cartTotal}
              </div>
              <div style={{ fontSize: 11, color: "#94a3b8" }}>
                From {restaurant.name} · COD available
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => setView("cart")}
                style={{
                  background: "#ffffff",
                  color: "#0f172a",
                  border: "none",
                  borderRadius: 12,
                  padding: "9px 16px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                View Cart
              </button>
              <button
                type="button"
                disabled={placing}
                onClick={handlePlaceOrder}
                style={{
                  background: "#059669",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 12,
                  padding: "9px 16px",
                  fontSize: 13,
                  fontWeight: 900,
                  cursor: "pointer",
                  opacity: placing ? 0.65 : 1,
                }}
              >
                {placing ? "Placing..." : "Place Order"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
