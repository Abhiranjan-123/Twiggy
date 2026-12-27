"use client";

import { useEffect, useMemo, useState } from "react";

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
    if (!seen.has(key)) {
      seen.set(key, d);
    }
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
  if (name.includes("biryani") || name.includes("rice")) {
    return DISH_FALLBACKS[2];
  }
  if (name.includes("burger")) {
    return DISH_FALLBACKS[3];
  }
  if (name.includes("pizza")) {
    return DISH_FALLBACKS[4];
  }
  return DISH_FALLBACKS[index % DISH_FALLBACKS.length];
}

function isNonVegDish(dish) {
  const diet = String(dish?.diet || "").toLowerCase();
  return dish?.isVeg === false || diet === "nonveg" || diet === "non-veg";
}

export default function RestaurantMenuModal({ restaurant, api, onClose, onAddDish }) {
  const [dishes, setDishes] = useState([]);
  const [query, setQuery] = useState("");
  const [dietFilter, setDietFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!restaurant) return;
    const controller = new AbortController();
    let active = true;

    setDishes([]);
    setQuery("");
    setDietFilter("all");
    setError("");
    setLoading(true);

    const baseApi = String(api || "").replace(/\/$/, "");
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
  }, [restaurant, api]);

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

  if (!restaurant) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-[2px] sm:p-6"
    >
      <div className="relative flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white text-slate-950 shadow-2xl">
        <div className="border-b border-slate-200 p-5">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-900 transition hover:bg-slate-200"
          >
            ✕
          </button>

          <h2 className="pr-10 text-xl font-black text-slate-950">{restaurant.name}</h2>
          <p className="text-xs font-semibold text-slate-600">
            ★ {restaurant.rating ?? "4.3"} · {restaurant.etaMinutes ?? 30} min · {filtered.length}{" "}
            {filtered.length === 1 ? "dish" : "dishes"} ({columns.length}{" "}
            {columns.length === 1 ? "column" : "columns"} of max 5)
          </p>

          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search inside this restaurant menu..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-950 outline-none transition focus:border-orange-500"
            />
            <div className="flex flex-wrap gap-1.5">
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    dietFilter === chip.id
                      ? "bg-slate-950 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto overflow-y-auto p-5">
          {loading ? (
            <p className="text-sm font-medium text-slate-600">Loading menu...</p>
          ) : error ? (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">
              {error}
            </p>
          ) : columns.length === 0 ? (
            <p className="text-sm font-medium text-slate-600">No dishes match your filter.</p>
          ) : (
            <div className="flex min-w-max items-start gap-4">
              {columns.map((colDishes, colIdx) => (
                <div
                  key={`col-${colIdx}`}
                  className="flex w-[320px] shrink-0 flex-col gap-3 sm:w-[350px]"
                >
                  {colDishes.map((dish, rowIdx) => {
                    const globalIdx = colIdx * 5 + rowIdx;
                    const dishKey = getDishKey(dish, globalIdx);
                    const imgSrc = getDishImage(dish, globalIdx);
                    const nonVeg = isNonVegDish(dish);
                    const price = Number(dish?.price ?? dish?.amount ?? 0);

                    return (
                      <div
                        key={dishKey}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs transition hover:border-orange-300"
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
                          className="h-20 w-24 shrink-0 rounded-lg bg-slate-100 object-cover"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                                nonVeg ? "bg-red-600" : "bg-emerald-600"
                              }`}
                            />
                            <p className="truncate text-sm font-bold text-slate-950">
                              {dish?.name}
                            </p>
                          </div>
                          <p className="mt-1 text-sm font-extrabold text-slate-900">
                            {Number.isFinite(price) && price > 0 ? `₹${price}` : "Price on request"}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500">
                            {dish?.prepTime || 15} min
                            {dish?.isJain ? " · Jain" : ""}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onAddDish?.(restaurant, dish)}
                          className="shrink-0 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-orange-700 active:scale-[0.98] sm:text-sm"
                        >
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
