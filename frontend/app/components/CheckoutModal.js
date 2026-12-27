"use client";

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "twiggy_active_order";

function computeCartTotal(items = []) {
  return items.reduce(
    (sum, item) => sum + Number(item?.price || 0) * Math.max(1, Number(item?.qty || 1)),
    0
  );
}

export default function CheckoutModal({
  open,
  api,
  token,
  user,
  cart,
  total,
  defaultAddress,
  onClose,
  onOrderPlaced,
  onConfirmCOD,
}) {
  const [location, setLocation] = useState(defaultAddress || "Patna, IN");
  const [receiverName, setReceiverName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [houseName, setHouseName] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
  const [streetName, setStreetName] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setLocation(defaultAddress || user?.city || user?.location || "Patna, IN");
    setReceiverName((prev) => prev || user?.name || "");
    setPhone((prev) => prev || user?.phone || "");
  }, [open, defaultAddress, user]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !submitting) {
        setConfirmedOrder(null);
        setError("");
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onClose]);

  const items = useMemo(
    () => (Array.isArray(cart) ? cart : cart?.items || []),
    [cart]
  );

  const computedTotal = useMemo(() => {
    const propTotal = Number(total);
    if (Number.isFinite(propTotal) && propTotal > 0) return propTotal;
    return computeCartTotal(items);
  }, [total, items]);

  if (!open) return null;

  const restaurantId =
    cart?.restaurantId || items[0]?.restaurantId || items[0]?.restaurantExternalId || "";
  const restaurantName = cart?.restaurantName || items[0]?.restaurantName || "";

  function resetAndClose() {
    setConfirmedOrder(null);
    setError("");
    onClose?.();
  }

  async function handleConfirm(e) {
    e.preventDefault();
    setError("");

    const cleanName = receiverName.trim();
    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    const cleanHouse = houseName.trim();
    const cleanFlat = flatNumber.trim();
    const cleanStreet = streetName.trim();
    const cleanPin = pinCode.replace(/\D/g, "").slice(0, 6);
    const cleanCity = (location || "Patna, IN").trim();

    if (!cleanName) {
      setError("Please enter Receiver's Name.");
      return;
    }
    if (!/^\d{10}$/.test(cleanPhone)) {
      setError("Please enter a valid 10-digit Receiver Phone Number.");
      return;
    }
    if (!cleanHouse || !cleanFlat || !cleanStreet || !/^\d{6}$/.test(cleanPin)) {
      setError("Please fill House Name, Flat Number, Street Name, and 6-digit Pin Code.");
      return;
    }

    setSubmitting(true);

    const baseUrl = String(
      api || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
    ).replace(/\/+$/, "");
    const authToken =
      token || (typeof window !== "undefined" ? localStorage.getItem("twiggy_token") : "");

    const fullAddress = `Flat ${cleanFlat}, ${cleanHouse}, ${cleanStreet}, ${cleanCity} - ${cleanPin}`;

    const deliveryDetails = {
      receiverName: cleanName,
      receiverPhone: cleanPhone,
      houseName: cleanHouse,
      flatNumber: cleanFlat,
      streetName: cleanStreet,
      pinCode: cleanPin,
      location: cleanCity,
      fullAddress,
    };

    const payload = {
      address: fullAddress,
      location: cleanCity,
      houseName: cleanHouse,
      houseNumber: cleanFlat,
      flatNumber: cleanFlat,
      streetName: cleanStreet,
      pinCode: cleanPin,
      receiverName: cleanName,
      phone: cleanPhone,
      deliveryDetails,
      paymentMethod,
      restaurantId,
      restaurantName,
      items,
      cart: items,
      total: computedTotal,
      source: "web",
    };

    try {
      const res = await fetch(`${baseUrl}/api/orders`, {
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
        setError(data.error || data.message || `Could not place order (${res.status}).`);
        return;
      }

      const rawOrder = data.order || data;
      const etaMinutes = Number(rawOrder?.etaMinutes ?? 28);
      const placedAt = Date.now();
      const order = {
        ...rawOrder,
        id: rawOrder?.id || rawOrder?._id || `ORD-${placedAt}`,
        orderId: rawOrder?.orderId || rawOrder?.id || `ORD-${placedAt}`,
        restaurantName: rawOrder?.restaurantName || restaurantName,
        address: rawOrder?.address || fullAddress,
        location: rawOrder?.location || cleanCity,
        receiverName: rawOrder?.receiverName || cleanName,
        deliveryDetails,
        paymentMethod,
        total: Number(rawOrder?.total ?? computedTotal),
        status: rawOrder?.status || "PLACED",
        etaMinutes,
        placedAt,
        expiresAt: rawOrder?.expiresAt || placedAt + etaMinutes * 60 * 1000,
      };

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
      } catch {}

      setConfirmedOrder(order);
      onOrderPlaced?.(order);
      if (paymentMethod === "COD") {
        onConfirmCOD?.(order);
      }
    } catch {
      setError(`Network error while confirming order (${baseUrl}/api/orders).`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) resetAndClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.65)",
        padding: 16,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 520,
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 22,
          border: "1px solid #e2e8f0",
          background: "#ffffff",
          color: "#0f172a",
          padding: 24,
          boxShadow: "0 28px 70px rgba(0,0,0,0.38)",
        }}
      >
        <button
          type="button"
          onClick={resetAndClose}
          aria-label="Close checkout"
          style={{
            position: "absolute",
            right: 16,
            top: 16,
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

        {confirmedOrder ? (
          <div
            style={{
              borderRadius: 18,
              background: "#059669",
              color: "#ffffff",
              padding: 24,
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div
              style={{
                width: 72,
                height: 72,
                margin: "0 auto",
                borderRadius: 999,
                border: "4px solid #ffffff",
                background: "#047857",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 32,
                fontWeight: 900,
              }}
            >
              ✓
            </div>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>Order Confirmed</h2>
            <p style={{ margin: 0, fontSize: 13, color: "#ecfdf5", fontWeight: 600 }}>
              {confirmedOrder.paymentMethod || "COD"} · Delivering to{" "}
              <strong>{confirmedOrder.address}</strong> for{" "}
              <strong>{confirmedOrder.receiverName || receiverName}</strong>.
            </p>
            <div
              style={{
                borderRadius: 12,
                background: "rgba(255,255,255,0.16)",
                padding: "8px 12px",
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              Estimated arrival: {confirmedOrder.etaMinutes || 28} mins ·{" "}
              {confirmedOrder.status || "CONFIRMED"}
            </div>
            <button
              type="button"
              onClick={resetAndClose}
              style={{
                width: "100%",
                border: "none",
                borderRadius: 12,
                background: "#0f172a",
                color: "#ffffff",
                padding: "11px 16px",
                fontSize: 13,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Track Live Order
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} style={{ display: "flex", flexDirection: "column", gap: 13 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 900 }}>Delivery Details</h2>
              <p style={{ margin: "3px 0 0", fontSize: 12, color: "#475569", fontWeight: 600 }}>
                Receiver info, complete address &amp; Cash on Delivery
              </p>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Receiver&apos;s Name
                </label>
                <input
                  type="text"
                  placeholder="Receiver's name"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Receiver Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="10-digit phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  House Name
                </label>
                <input
                  type="text"
                  placeholder="House / building name"
                  value={houseName}
                  onChange={(e) => setHouseName(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Flat Number
                </label>
                <input
                  type="text"
                  placeholder="Flat / floor number"
                  value={flatNumber}
                  onChange={(e) => setFlatNumber(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Street Name
                </label>
                <input
                  type="text"
                  placeholder="Street / road / locality"
                  value={streetName}
                  onChange={(e) => setStreetName(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Pin Code
                </label>
                <input
                  type="text"
                  placeholder="6-digit pin"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                  required
                  style={{
                    width: "100%",
                    borderRadius: 12,
                    border: "1px solid #cbd5e1",
                    padding: "10px 12px",
                    fontSize: 13,
                    fontWeight: 600,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                City / Location
              </label>
              <input
                type="text"
                placeholder="Location (from dashboard)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
                style={{
                  width: "100%",
                  borderRadius: 12,
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  padding: "10px 12px",
                  fontSize: 13,
                  fontWeight: 600,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setPaymentMethod("COD")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                borderRadius: 12,
                border: "1px solid #059669",
                background: "#ecfdf5",
                color: "#065f46",
                padding: "10px 14px",
                fontSize: 13,
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              <span>Cash on Delivery (COD)</span>
              <span
                style={{
                  borderRadius: 999,
                  background: "#059669",
                  color: "#ffffff",
                  padding: "2px 10px",
                  fontSize: 11,
                }}
              >
                Selected
              </span>
            </button>

            {error && (
              <p
                style={{
                  margin: 0,
                  borderRadius: 10,
                  background: "#fef2f2",
                  color: "#b91c1c",
                  padding: "8px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || items.length === 0}
              style={{
                width: "100%",
                border: "none",
                borderRadius: 12,
                background: "#059669",
                color: "#ffffff",
                padding: "12px 16px",
                fontSize: 14,
                fontWeight: 900,
                cursor: submitting || items.length === 0 ? "not-allowed" : "pointer",
                opacity: submitting || items.length === 0 ? 0.5 : 1,
              }}
            >
              {submitting ? "Confirming..." : `Confirm Order (₹${computedTotal})`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
