"use client";

import { useEffect, useMemo, useState } from "react";
import LiveTrackingBanner from "../../components/LiveTrackingBanner";
import LocationDrawer from "../../components/LocationDrawer";



const CART_KEY = "twiggy_cart";
const ORDER_KEY = "twiggy_active_order";
const LOC_KEY = "twiggy_location";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://twiggy-api-qkyw.onrender.com"
).replace(/\/+$/, "");

const DISH_FALLBACKS = [
  "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80",
];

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
  const n = String(dish?.name || "").toLowerCase();
  if (n.includes("dosa") || n.includes("idli") || n.includes("vada") || n.includes("upma")) {
    return DISH_FALLBACKS[0];
  }
  if (n.includes("biryani") || n.includes("rice")) return DISH_FALLBACKS[2];
  if (n.includes("burger")) return DISH_FALLBACKS[3];
  if (n.includes("pizza")) return DISH_FALLBACKS[4];
  return DISH_FALLBACKS[idx % DISH_FALLBACKS.length];
}

function isNonVegDish(dish) {
  const diet = String(dish?.diet || "").toLowerCase();
  return dish?.isVeg === false || diet === "nonveg" || diet === "non-veg";
}

function broadcastCart(items, restaurantName = "", restaurantId = "") {
  if (typeof window === "undefined") return;
  const payload = { items, restaurantName, restaurantId };
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent("twiggy:cart-updated", { detail: payload }));
  } catch {}
}

export default function RestaurantClient({ id }) {
  const [restaurant, setRestaurant] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [query, setQuery] = useState("");
  const [dietFilter, setDietFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Cart & modals
  const [cartMap, setCartMap] = useState({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState(null);

  // Delivery details form
  const [city, setCity] = useState("Patna, Bihar, India");
  const [receiverName, setReceiverName] = useState("");
  const [phone, setPhone] = useState("");
  const [houseName, setHouseName] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
  const [streetName, setStreetName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  // Hydrate saved cart, location, and active order
  useEffect(() => {
    try {
      const savedCart = JSON.parse(localStorage.getItem(CART_KEY) || "null");
      if (Array.isArray(savedCart?.items) && savedCart.items.length > 0) {
        const nextMap = {};
        for (const item of savedCart.items) {
          const k = item.key || item.dishId || item.name;
          if (k) nextMap[k] = item;
        }
        setCartMap(nextMap);
      }
      const savedLoc = localStorage.getItem(LOC_KEY);
      if (savedLoc) setCity(savedLoc);

      const savedOrder = JSON.parse(localStorage.getItem(ORDER_KEY) || "null");
      const st = String(savedOrder?.status || "").toUpperCase();
      if (savedOrder && st !== "DELIVERED" && st !== "CANCELLED") {
        setActiveOrder(savedOrder);
      }
    } catch {}
  }, []);

  // Load restaurant & menu
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(
          `${API_URL}/api/restaurants/${encodeURIComponent(id)}/menu`,
          { cache: "no-store", credentials: "include", signal: controller.signal }
        );
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody?.error || `Menu fetch failed (${res.status})`);
        }
        const data = await res.json();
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter((d) => {
      const okName = !q || String(d?.name || "").toLowerCase().includes(q);
      if (!okName) return false;
      if (dietFilter === "veg") return !isNonVegDish(d);
      if (dietFilter === "nonveg") return isNonVegDish(d);
      if (dietFilter === "jain") return Boolean(d?.isJain);
      return true;
    });
  }, [dishes, query, dietFilter]);

  // 4 dishes per column
  const columns = useMemo(() => {
    const cols = [];
    for (let i = 0; i < filtered.length; i += 4) {
      cols.push(filtered.slice(i, i + 4));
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

  function syncCartMap(nextMap) {
    setCartMap(nextMap);
    const items = Object.values(nextMap);
    broadcastCart(
      items,
      restaurant?.name || items[0]?.restaurantName || "",
      restaurant?.externalId || restaurant?.id || id
    );
  }

  function addDish(dish, idx) {
    const key = getDishKey(dish, idx);
    const price = Number(dish?.price ?? dish?.amount ?? 140);
    const image = getDishImage(dish, idx);
    const nextMap = { ...cartMap };
    if (nextMap[key]) {
      nextMap[key] = { ...nextMap[key], qty: nextMap[key].qty + 1 };
    } else {
      nextMap[key] = {
        key,
        dishId: dish?.dishId || dish?.id || dish?._id || key,
        externalId: dish?.externalId || dish?.dishId || key,
        name: dish?.name || "Dish",
        price: Number.isFinite(price) && price > 0 ? price : 140,
        image,
        restaurantId: restaurant?.externalId || restaurant?.id || id,
        restaurantName: restaurant?.name || "Restaurant",
        qty: 1,
      };
    }
    syncCartMap(nextMap);
  }

  function updateQty(key, delta) {
    const nextMap = { ...cartMap };
    const curr = nextMap[key];
    if (!curr) return;
    const nextQty = curr.qty + delta;
    if (nextQty <= 0) delete nextMap[key];
    else nextMap[key] = { ...curr, qty: nextQty };
    syncCartMap(nextMap);
  }

  async function handleConfirmOrder(e) {
    e.preventDefault();
    setCheckoutError("");

    const cleanName = receiverName.trim();
    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    const cleanPin = pinCode.replace(/\D/g, "").slice(0, 6);

    if (!cleanName) return setCheckoutError("Receiver name daalo.");
    if (!/^\d{10}$/.test(cleanPhone)) return setCheckoutError("10-digit phone number daalo.");
    if (!houseName.trim() || !flatNumber.trim() || !streetName.trim() || !/^\d{6}$/.test(cleanPin)) {
      return setCheckoutError("House, Flat, Street aur 6-digit Pin Code bharo.");
    }

    setPlacing(true);
    const fullAddress = `Flat ${flatNumber.trim()}, ${houseName.trim()}, ${streetName.trim()}, ${city.trim()} - ${cleanPin}`;
    const token = typeof window !== "undefined" ? localStorage.getItem("twiggy_token") || "" : "";

    try {
      const res = await fetch(`${API_URL}/api/orders`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          restaurantId: restaurant?.externalId || restaurant?.id || id,
          restaurantName: restaurant?.name || "Restaurant",
          address: fullAddress,
          location: city.trim(),
          receiverName: cleanName,
          phone: cleanPhone,
          deliveryDetails: {
            receiverName: cleanName,
            receiverPhone: cleanPhone,
            houseName: houseName.trim(),
            flatNumber: flatNumber.trim(),
            streetName: streetName.trim(),
            pinCode: cleanPin,
            fullAddress,
          },
          paymentMethod: "COD",
          items: cartItems,
          cart: cartItems,
          total: cartTotal,
          source: "web",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || `Order failed (${res.status})`);

      const raw = data.order || data;
      const etaMinutes = Number(raw?.etaMinutes ?? 28);
      const placedAt = Date.now();
      const order = {
        ...raw,
        id: raw?.id || raw?._id || `ORD-${placedAt}`,
        orderId: raw?.orderId || raw?.id || `ORD-${placedAt}`,
        restaurantName: raw?.restaurantName || restaurant?.name || "Restaurant",
        receiverName: cleanName,
        address: raw?.address || fullAddress,
        status: "PLACED",
        total: Number(raw?.total ?? cartTotal),
        etaMinutes,
        placedAt,
        expiresAt: raw?.expiresAt || placedAt + etaMinutes * 60 * 1000,
      };

      // Reset cart to 0 everywhere
      syncCartMap([]);
      setCheckoutOpen(false);
      setCartOpen(false);

      setActiveOrder(order);
      try {
        localStorage.setItem(ORDER_KEY, JSON.stringify(order));
        window.dispatchEvent(new CustomEvent("twiggy:order-updated", { detail: order }));
      } catch {}
    } catch (err) {
      setCheckoutError(err?.message || "Order place nahi ho paya.");
    } finally {
      setPlacing(false);
    }
  }

  if (loading) {
    return <div style={{ padding: 32, fontWeight: 800, color: "#0f172a" }}>Loading menu...</div>;
  }
  if (error) {
    return <div style={{ padding: 32, fontWeight: 800, color: "#b91c1c" }}>{error}</div>;
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f4f6f8", color: "#0f172a", paddingBottom: 110 }}>
      {/* Top Bar */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          background: "#0b1220",
          color: "#ffffff",
          padding: "14px 22px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <a
            href="/"
            style={{
              background: "#1e293b",
              color: "#ffffff",
              textDecoration: "none",
              padding: "9px 14px",
              borderRadius: 12,
              fontSize: 13,
              fontWeight: 800,
              border: "1px solid #334155",
            }}
          >
            ← Main Dashboard
          </a>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900 }}>{restaurant?.name || "Restaurant"}</div>
            <div style={{ fontSize: 12, color: "#94a3b8" }}>
              ★ {restaurant?.rating ?? "4.4"} · {restaurant?.etaMinutes ?? 30} min · {filtered.length} dishes
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => setLocationOpen(true)}
            style={{
              background: "#1e293b",
              color: "#e2e8f0",
              border: "1px solid #334155",
              borderRadius: 12,
              padding: "9px 14px",
              fontSize: 12,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            📍 {city}
          </button>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            style={{
              background: "#16a34a",
              color: "#ffffff",
              border: "none",
              borderRadius: 12,
              padding: "10px 18px",
              fontSize: 13,
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            🛒 Cart ({cartCount}) · ₹{cartTotal}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ maxWidth: 1340, margin: "20px auto 0", padding: "0 20px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes..."
            style={{
              flex: 1,
              minWidth: 240,
              background: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: 14,
              padding: "12px 16px",
              fontSize: 14,
              fontWeight: 600,
              outline: "none",
            }}
          />
          <div style={{ display: "flex", gap: 8 }}>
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
                  borderRadius: 12,
                  padding: "10px 16px",
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: "pointer",
                  background: dietFilter === chip.id ? "#0b1220" : "#ffffff",
                  color: dietFilter === chip.id ? "#ffffff" : "#334155",
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Dishes Per Column Horizontal Aesthetic Grid */}
        <div
          style={{
            marginTop: 22,
            display: "flex",
            gap: 20,
            overflowX: "auto",
            paddingBottom: 14,
            alignItems: "flex-start",
          }}
        >
          {columns.map((col, colIdx) => (
            <div
              key={`col-${colIdx}`}
              style={{
                width: 410,
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              {col.map((dish, rowIdx) => {
                const gIdx = colIdx * 4 + rowIdx;
                const key = getDishKey(dish, gIdx);
                const price = Number(dish?.price ?? dish?.amount ?? 140);
                const nonVeg = isNonVegDish(dish);
                const qty = cartMap[key]?.qty || 0;

                return (
                  <div
                    key={key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 16,
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: 20,
                      padding: 16,
                      minHeight: 132,
                      boxShadow: "0 8px 24px rgba(15,23,42,0.06)",
                    }}
                  >
                    <img
                      src={getDishImage(dish, gIdx)}
                      alt={dish?.name || "Dish"}
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.dataset.fb) return;
                        e.currentTarget.dataset.fb = "1";
                        e.currentTarget.src = DISH_FALLBACKS[gIdx % DISH_FALLBACKS.length];
                      }}
                      style={{
                        width: 118,
                        height: 102,
                        borderRadius: 16,
                        objectFit: "cover",
                        flexShrink: 0,
                        background: "#f1f5f9",
                      }}
                    />

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <span
                          style={{
                            width: 11,
                            height: 11,
                            borderRadius: 999,
                            background: nonVeg ? "#dc2626" : "#16a34a",
                            flexShrink: 0,
                          }}
                        />
                        <div
                          style={{
                            fontSize: 16,
                            fontWeight: 900,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {dish?.name}
                        </div>
                      </div>
                      <div style={{ marginTop: 6, fontSize: 17, fontWeight: 900, color: "#0b1220" }}>
                        ₹{Number.isFinite(price) && price > 0 ? price : 140}
                      </div>
                      <div style={{ marginTop: 2, fontSize: 12, color: "#64748b", fontWeight: 700 }}>
                        {dish?.prepTime || 15} min{dish?.isJain ? " · Jain" : ""}
                      </div>
                    </div>

                    {qty === 0 ? (
                      <button
                        type="button"
                        onClick={() => addDish(dish, gIdx)}
                        style={{
                          background: "#16a34a",
                          color: "#ffffff",
                          border: "none",
                          borderRadius: 14,
                          padding: "12px 20px",
                          fontSize: 14,
                          fontWeight: 900,
                          cursor: "pointer",
                          flexShrink: 0,
                          boxShadow: "0 8px 18px rgba(22,163,74,0.28)",
                        }}
                      >
                        Add
                      </button>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          background: "#f0fdf4",
                          border: "1.5px solid #16a34a",
                          borderRadius: 14,
                          padding: "6px 10px",
                          flexShrink: 0,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => updateQty(key, -1)}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 9,
                            border: "none",
                            background: "#dcfce7",
                            color: "#166534",
                            fontWeight: 900,
                            fontSize: 16,
                            cursor: "pointer",
                          }}
                        >
                          -
                        </button>
                        <span style={{ minWidth: 20, textAlign: "center", fontWeight: 900, fontSize: 15 }}>
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(key, 1)}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 9,
                            border: "none",
                            background: "#16a34a",
                            color: "#ffffff",
                            fontWeight: 900,
                            fontSize: 16,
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
      </div>

      {/* Right-Side Cart Drawer Box */}
      {cartOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            display: "flex",
            justifyContent: "flex-end",
            background: "rgba(2,6,23,0.58)",
          }}
        >
          <div
            style={{
              width: "min(92vw, 430px)",
              height: "100%",
              background: "#ffffff",
              padding: 22,
              display: "flex",
              flexDirection: "column",
              boxShadow: "-18px 0 50px rgba(0,0,0,0.3)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900 }}>Your Cart</h2>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "#64748b", fontWeight: 600 }}>
                  {restaurant?.name || "Restaurant"} · {cartCount} items
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 999,
                  border: "none",
                  background: "#f1f5f9",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", marginTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              {cartItems.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: 14 }}>Cart empty hai.</p>
              ) : (
                cartItems.map((item) => (
                  <div
                    key={item.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: 12,
                      borderRadius: 16,
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <img
                      src={item.image || DISH_FALLBACKS[0]}
                      alt={item.name}
                      style={{ width: 64, height: 56, borderRadius: 12, objectFit: "cover" }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 800 }}>{item.name}</div>
                      <div style={{ fontSize: 12, color: "#475569" }}>
                        ₹{item.price} × {item.qty} = <strong>₹{item.price * item.qty}</strong>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => updateQty(item.key, -1)}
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
                      <span style={{ minWidth: 18, textAlign: "center", fontWeight: 900 }}>{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.key, 1)}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          border: "none",
                          background: "#16a34a",
                          color: "#fff",
                          fontWeight: 900,
                          cursor: "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, fontWeight: 900 }}>
                <span>Total</span>
                <span>₹{cartTotal}</span>
              </div>
              <button
                type="button"
                disabled={cartItems.length === 0}
                onClick={() => {
                  setCheckoutError("");
                  setCheckoutOpen(true);
                }}
                style={{
                  marginTop: 12,
                  width: "100%",
                  border: "none",
                  borderRadius: 14,
                  background: "#16a34a",
                  color: "#ffffff",
                  padding: "14px 18px",
                  fontSize: 15,
                  fontWeight: 900,
                  cursor: cartItems.length === 0 ? "not-allowed" : "pointer",
                  opacity: cartItems.length === 0 ? 0.45 : 1,
                }}
              >
                Place Order · OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Details Box */}
      {checkoutOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !placing) setCheckoutOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 70,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(2,6,23,0.72)",
            padding: 16,
          }}
        >
          <form
            onSubmit={handleConfirmOrder}
            style={{
              width: "100%",
              maxWidth: 520,
              background: "#ffffff",
              borderRadius: 22,
              padding: 24,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              boxShadow: "0 28px 70px rgba(0,0,0,0.45)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Delivery Details</h2>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                style={{ border: "none", background: "#f1f5f9", borderRadius: 999, width: 34, height: 34, fontWeight: 900, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <input
                type="text"
                placeholder="Receiver Name"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
              <input
                type="tel"
                placeholder="Receiver Phone (10 digits)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <input
                type="text"
                placeholder="House / Building Name"
                value={houseName}
                onChange={(e) => setHouseName(e.target.value)}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
              <input
                type="text"
                placeholder="Flat Number"
                value={flatNumber}
                onChange={(e) => setFlatNumber(e.target.value)}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
              <input
                type="text"
                placeholder="Street Name"
                value={streetName}
                onChange={(e) => setStreetName(e.target.value)}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
              <input
                type="text"
                placeholder="Pin Code"
                maxLength={6}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                required
                style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
            </div>

            <input
              type="text"
              placeholder="City / Delivering Place"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              required
              style={{ padding: "11px 12px", borderRadius: 12, border: "1px solid #cbd5e1", fontSize: 13 }}
            />

            {checkoutError && (
              <div style={{ background: "#fef2f2", color: "#b91c1c", padding: "9px 12px", borderRadius: 10, fontSize: 12, fontWeight: 700 }}>
                {checkoutError}
              </div>
            )}

            <button
              type="submit"
              disabled={placing}
              style={{
                marginTop: 4,
                width: "100%",
                border: "none",
                borderRadius: 14,
                background: "#16a34a",
                color: "#ffffff",
                padding: "13px 18px",
                fontSize: 15,
                fontWeight: 900,
                cursor: "pointer",
                opacity: placing ? 0.65 : 1,
              }}
            >
              {placing ? "Placing Order..." : `OK — Place Order (₹${cartTotal})`}
            </button>
          </form>
        </div>
      )}

      {/* Location Drawer */}
      <LocationDrawer
        open={locationOpen}
        currentLocation={city}
        onClose={() => setLocationOpen(false)}
        onSelectLocation={(loc) => {
          setCity(loc);
          try {
            localStorage.setItem(LOC_KEY, loc);
            window.dispatchEvent(new CustomEvent("twiggy:location-updated", { detail: loc }));
          } catch {}
          setLocationOpen(false);
        }}
      />

      {/* Live Tracking Banner */}
      <LiveTrackingBanner
        api={API_URL}
        order={activeOrder}
        onDismiss={() => setActiveOrder(null)}
      />
    </div>
  );
}
