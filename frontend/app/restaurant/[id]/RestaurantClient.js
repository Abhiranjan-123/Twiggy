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

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://twiggy-api-qkyw.onrender.com"
).replace(/\/+$/, "");

function getDishKey(dish, idx = 0) {
  const raw =
    dish?.externalId ||
    dish?.dishId ||
    dish?._id ||
    dish?.id ||
    `${dish?.name || "dish"}-${dish?.price ?? ""}-${dish?.diet || ""}`;
  return String(raw || `dish-${idx}`).trim();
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

function getDishImage(dish, idx = 0) {
  if (dish?.image && typeof dish.image === "string" && dish.image.trim()) {
    return dish.image.trim();
  }
  const name = String(dish?.name || "").toLowerCase();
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
  return DISH_FALLBACKS[idx % DISH_FALLBACKS.length];
}

function isNonVegDish(dish) {
  const diet = String(dish?.diet || "").toLowerCase();
  return dish?.isVeg === false || diet === "nonveg" || diet === "non-veg";
}

function formatStage(status) {
  return String(status || "PLACED").replaceAll("_", " ");
}

export default function RestaurantClient({ id }) {
  const [restaurant, setRestaurant] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [query, setQuery] = useState("");
  const [dietFilter, setDietFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Cart & order flow: menu -> cart -> live banner
  const [view, setView] = useState("menu");
  const [cartMap, setCartMap] = useState({});
  const [address, setAddress] = useState("Patna, Bihar, India");
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [liveOrder, setLiveOrder] = useState(null);
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");
      try {
        const resMenu = await fetch(
          `${API_URL}/api/restaurants/${encodeURIComponent(id)}/menu`,
          { cache: "no-store", credentials: "include", signal: controller.signal }
        );

        if (!resMenu.ok) {
          const errBody = await resMenu.json().catch(() => ({}));
          throw new Error(errBody?.error || `Menu fetch failed (${resMenu.status})`);
        }

        const data = await resMenu.json();
        if (!active) return;

        setRestaurant(data.restaurant || null);
        const raw = Array.isArray(data.dishes)
          ? data.dishes
          : Array.isArray(data.menu)
          ? data.menu
          : [];
        setDishes(dedupeDishes(raw));
      } catch (err) {
        if (!active || err?.name === "AbortError") return;
        setError(err.message || "Failed to load restaurant");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
      controller.abort();
    };
  }, [id]);

  // Restore active order from localStorage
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

  // Live countdown ticker for banner
  useEffect(() => {
    if (!liveOrder?.expiresAt) return;
    const tick = () => {
      const left = Math.max(0, Math.floor((liveOrder.expiresAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 || String(liveOrder.status || "").toUpperCase() === "DELIVERED") {
        setLiveOrder(null);
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [liveOrder]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      const matchName = !q || String(d?.name || "").toLowerCase().includes(q);
      if (!matchName) return false;
      if (dietFilter === "veg") return !isNonVegDish(d);
      if (dietFilter === "nonveg") return isNonVegDish(d);
      if (dietFilter === "jain") return Boolean(d?.isJain);
      return true;
    });
  }, [dishes, query, dietFilter]);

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

  function addDish(dish, idx) {
    const key = getDishKey(dish, idx);
    const price = Number(dish?.price ?? dish?.amount ?? 120);
    const image = getDishImage(dish, idx);
    const restName = restaurant?.name || "Restaurant";

    setCartMap((prev) => {
      const curr = prev[key];
      if (curr) return { ...prev, [key]: { ...curr, qty: curr.qty + 1 } };
      return {
        ...prev,
        [key]: {
          key,
          dishId: dish?.dishId || dish?.id || dish?._id || key,
          externalId: dish?.externalId || dish?.dishId || key,
          name: dish?.name || "Dish",
          price: Number.isFinite(price) && price > 0 ? price : 120,
          image,
          restaurantId: restaurant?.externalId || restaurant?.id || restaurant?._id || id,
          restaurantName: restName,
          qty: 1,
        },
      };
    });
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
      typeof window !== "undefined" ? localStorage.getItem("twiggy_token") || "" : "";

    const payload = {
      restaurantId: restaurant?.externalId || restaurant?.id || restaurant?._id || id,
      restaurantName: restaurant?.name || "Restaurant",
      address: (address || "Patna, Bihar, India").trim(),
      paymentMethod: "COD",
      items: cartItems,
      cart: cartItems,
      total: cartTotal,
      source: "web",
    };

    try {
      const res = await fetch(`${API_URL}/api/orders`, {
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
        restaurantName: raw?.restaurantName || payload.restaurantName,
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
    } catch (err) {
      setOrderError(err?.message || "Could not place order.");
    } finally {
      setPlacing(false);
    }
  }

  if (loading) {
    return <div style={{ padding: 28, fontWeight: 700 }}>Loading restaurant &amp; dishes...</div>;
  }
  if (error) {
    return (
      <div style={{ padding: 28, color: "#b91c1c", fontWeight: 700 }}>
        {error}
      </div>
    );
  }

  const stageIdx = Math.max(
    0,
    ORDER_STAGES.indexOf(String(liveOrder?.status || "PLACED").toUpperCase())
  );
  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a", paddingBottom: 92 }}>
      {/* Live Order Banner */}
      {liveOrder && (
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 40,
            background: "#059669",
            color: "#ffffff",
            padding: "12px 20px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            boxShadow: "0 8px 24px rgba(5,150,105,0.3)",
          }}
        >
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ fontSize: 13, fontWeight: 900 }}>
              🚴 Live Order #{liveOrder.orderId} · {formatStage(liveOrder.status)} · {mins}:{secs} left
            </div>
            <div style={{ display: "flex", gap: 4, marginTop: 6, maxWidth: 420 }}>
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

      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "24px 18px" }}>
        {/* Header */}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 20,
            padding: 20,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 14,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>
              {restaurant?.name || "Restaurant"}
            </h1>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#475569", fontWeight: 600 }}>
              ★ {restaurant?.rating ?? "4.3"} · {restaurant?.etaMinutes ?? 30} min · {filtered.length} dishes
            </p>
          </div>

          <button
            type="button"
            onClick={() => setView(view === "cart" ? "menu" : "cart")}
            style={{
              background: view === "cart" ? "#0f172a" : "#ea580c",
              color: "#ffffff",
              border: "none",
              borderRadius: 12,
              padding: "10px 18px",
              fontSize: 13,
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            {view === "cart" ? "← Back to Menu" : `View Cart (${cartCount}) · ₹${cartTotal}`}
          </button>
        </div>

        {/* Cart View */}
        {view === "cart" ? (
          <div
            style={{
              marginTop: 20,
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 20,
              padding: 22,
              maxWidth: 720,
            }}
          >
            <h2 style={{ margin: "0 0 14px", fontSize: 19, fontWeight: 900 }}>Your Cart</h2>
            {cartItems.length === 0 ? (
              <p style={{ color: "#64748b", fontSize: 14 }}>Cart khali hai. Menu se dishes Add karo.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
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
                    }}
                  >
                    <img
                      src={item.image || DISH_FALLBACKS[0]}
                      alt={item.name}
                      style={{ width: 68, height: 58, borderRadius: 10, objectFit: "cover" }}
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

                <div style={{ marginTop: 6 }}>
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
                      padding: 10,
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
                    padding: 16,
                    borderRadius: 14,
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>Total (COD)</div>
                    <div style={{ fontSize: 22, fontWeight: 900 }}>₹{cartTotal}</div>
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
                      padding: "12px 24px",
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
        ) : (
          <>
            {/* Search & Filter */}
            <div style={{ marginTop: 16, display: "flex", flexWrap: "wrap", gap: 10 }}>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes..."
                style={{
                  flex: 1,
                  minWidth: 220,
                  background: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: 12,
                  padding: "10px 14px",
                  fontSize: 13,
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
                      border: "none",
                      borderRadius: 10,
                      padding: "8px 14px",
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                      background: dietFilter === chip.id ? "#0f172a" : "#ffffff",
                      color: dietFilter === chip.id ? "#ffffff" : "#334155",
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dish Grid */}
            <div
              style={{
                marginTop: 18,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
                gap: 14,
              }}
            >
              {filtered.map((dish, idx) => {
                const key = getDishKey(dish, idx);
                const price = Number(dish?.price ?? dish?.amount ?? 120);
                const nonVeg = isNonVegDish(dish);
                const qty = cartMap[key]?.qty || 0;

                return (
                  <div
                    key={key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: 16,
                      padding: 12,
                      boxShadow: "0 2px 10px rgba(15,23,42,0.04)",
                    }}
                  >
                    <img
                      src={getDishImage(dish, idx)}
                      alt={dish?.name || "Dish"}
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fb) return;
                        e.currentTarget.dataset.fb = "1";
                        e.currentTarget.src = DISH_FALLBACKS[idx % DISH_FALLBACKS.length];
                      }}
                      style={{
                        width: 92,
                        height: 78,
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
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {dish?.name}
                        </div>
                      </div>
                      <div style={{ marginTop: 4, fontSize: 14, fontWeight: 900 }}>
                        ₹{Number.isFinite(price) && price > 0 ? price : 120}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                        {dish?.prepTime || 15} min{dish?.isJain ? " · Jain" : ""}
                      </div>
                    </div>

                    {qty === 0 ? (
                      <button
                        type="button"
                        onClick={() => addDish(dish, idx)}
                        style={{
                          background: "#ea580c",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 12,
                          padding: "9px 15px",
                          fontSize: 13,
                          fontWeight: 900,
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
                          onClick={() => updateQty(key, -1)}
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
                          onClick={() => updateQty(key, 1)}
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
          </>
        )}
      </div>

      {/* Bottom View Cart Bar */}
      {cartCount > 0 && view === "menu" && (
        <div
          style={{
            position: "fixed",
            bottom: 16,
            left: "50%",
            transform: "translateX(-50%)",
            width: "min(94vw, 920px)",
            zIndex: 45,
            background: "#0f172a",
            color: "#ffffff",
            borderRadius: 18,
            padding: "12px 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            boxShadow: "0 18px 40px rgba(15,23,42,0.35)",
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 900 }}>
              {cartCount} {cartCount === 1 ? "item" : "items"} · ₹{cartTotal}
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              {restaurant?.name || "Restaurant"} · COD available
            </div>
          </div>
          <button
            type="button"
            onClick={() => setView("cart")}
            style={{
              background: "#ea580c",
              color: "#ffffff",
              border: "none",
              borderRadius: 12,
              padding: "10px 20px",
              fontSize: 13,
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            View Cart
          </button>
        </div>
      )}
    </div>
  );
}
