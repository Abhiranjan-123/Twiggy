"use client";

import { useEffect, useMemo, useState } from "react";

function computeCartTotal(items = []) {
  return items.reduce(
    (sum, item) => sum + Number(item?.price || 0) * Number(item?.qty || 1),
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
        id: rawOrder?.id || rawOrder?._id || `ORD-${Date.now()}`,
        orderId: rawOrder?.orderId || rawOrder?.id || `ORD-${Date.now()}`,
        restaurantName: rawOrder?.restaurantName || restaurantName,
        address: rawOrder?.address || fullAddress,
        location: rawOrder?.location || cleanCity,
        receiverName: rawOrder?.receiverName || cleanName,
        deliveryDetails,
        paymentMethod,
        total: Number(rawOrder?.total ?? computedTotal),
        etaMinutes,
        placedAt,
        expiresAt: rawOrder?.expiresAt || placedAt + etaMinutes * 60 * 1000,
      };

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-950 shadow-2xl">
        <button
          type="button"
          onClick={resetAndClose}
          aria-label="Close checkout"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-black text-slate-900 hover:bg-slate-200"
        >
          ✕
        </button>

        {confirmedOrder ? (
          <div className="space-y-4 rounded-2xl bg-emerald-600 p-6 text-center text-white">
            <div className="twiggy-confirm-circle mx-auto flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-emerald-700 text-3xl font-black text-white">
              ✓
            </div>
            <h2 className="text-2xl font-black">Order Confirmed</h2>
            <p className="text-sm font-semibold text-emerald-50">
              {confirmedOrder.paymentMethod || "COD"} · Delivering to{" "}
              <strong>{confirmedOrder.address}</strong> for{" "}
              <strong>{confirmedOrder.receiverName || receiverName}</strong>.
            </p>
            <p className="rounded-xl bg-white/15 py-2 text-xs font-extrabold text-white">
              Estimated arrival: {confirmedOrder.etaMinutes || 28} mins ·{" "}
              {confirmedOrder.status || "CONFIRMED"}
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="w-full rounded-xl bg-slate-950 py-2.5 text-sm font-bold text-white hover:bg-slate-900"
            >
              Track Live Order
            </button>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-3.5">
            <div>
              <h2 className="text-xl font-black text-slate-950">Delivery Details</h2>
              <p className="text-xs font-semibold text-slate-600">
                Receiver info, complete address &amp; Cash on Delivery
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Receiver&apos;s Name
                </label>
                <input
                  type="text"
                  placeholder="Receiver's name"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Receiver Phone Number
                </label>
                <input
                  type="tel"
                  placeholder="10-digit phone number"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  House Name
                </label>
                <input
                  type="text"
                  placeholder="House / building name"
                  value={houseName}
                  onChange={(e) => setHouseName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Flat Number
                </label>
                <input
                  type="text"
                  placeholder="Flat / floor number"
                  value={flatNumber}
                  onChange={(e) => setFlatNumber(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Street Name
                </label>
                <input
                  type="text"
                  placeholder="Street / road / locality"
                  value={streetName}
                  onChange={(e) => setStreetName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Pin Code
                </label>
                <input
                  type="text"
                  placeholder="6-digit pin"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                City / Location
              </label>
              <input
                type="text"
                placeholder="Location (from dashboard)"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600"
              />
            </div>

            <button
              type="button"
              onClick={() => setPaymentMethod("COD")}
              className={`flex w-full items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-bold ${
                paymentMethod === "COD"
                  ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                  : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <span>Cash on Delivery (COD)</span>
              <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs text-white">
                Selected
              </span>
            </button>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || items.length === 0}
              className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Confirming..." : `Confirm Order (₹${computedTotal})`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
