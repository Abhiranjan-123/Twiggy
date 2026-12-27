"use client";

import { useEffect, useState } from "react";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://twiggy-api-qkyw.onrender.com"
).replace(/\/+$/, "");

export default function RestaurantClient({ id }) {
  const [restaurant, setRestaurant] = useState(null);
  const [dishes, setDishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");
      try {
        const resMenu = await fetch(
          `${API_URL}/api/restaurants/${encodeURIComponent(id)}/menu`,
          { cache: "no-store" }
        );

        if (!resMenu.ok) {
          const errBody = await resMenu.json().catch(() => ({}));
          throw new Error(errBody?.error || `Menu fetch failed (${resMenu.status})`);
        }

        const data = await resMenu.json();
        if (!active) return;

        setRestaurant(data.restaurant || null);
        setDishes(Array.isArray(data.dishes) ? data.dishes : []);
      } catch (err) {
        if (active) setError(err.message || "Failed to load restaurant");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) return <div className="p-6">Loading restaurant & dishes...</div>;
  if (error) return <div className="p-6 text-red-500">{error}</div>;

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold">{restaurant?.name || "Restaurant"}</h1>
      <div className="mt-4 space-y-2">
        {dishes.map((dish, idx) => (
          <div key={dish._id || dish.id || idx} className="border p-3 rounded">
            {dish.name}
          </div>
        ))}
      </div>
    </div>
  );
}
