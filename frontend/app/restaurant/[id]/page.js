import RestaurantClient from "./RestaurantClient";
export default async function RestaurantPage({ params }) {
  const { id } = await params;
  return <RestaurantClient id={id} />;
}