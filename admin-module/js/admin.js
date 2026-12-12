const sampleUsers = [
  { id: 1, name: "Aarav Sharma", role: "Buyer", business: "-", gst: "-", status: "verified" },
  { id: 2, name: "Priya Nair", role: "Buyer", business: "-", gst: "-", status: "verified" },
  { id: 3, name: "Ramesh Kumar", role: "Dealer", business: "Metro Electronics", gst: "37AABCU9603R1ZM", status: "pending" },
  { id: 4, name: "Sneha Traders", role: "Dealer", business: "Sneha Wholesale", gst: "29AAACW3775F002", status: "verified" }
];

const samplePools = [
  { id: 101, product: "Ergonomic Office Chairs", category: "Furniture", target: 50, joined: 42, basePrice: 4500, deadline: "2026-12-20", status: "open" },
  { id: 102, product: "27-inch IPS Monitors", category: "Electronics", target: 30, joined: 30, basePrice: 14000, deadline: "2026-12-15", status: "open" }
];

const sampleBids = [
  { id: 201, poolId: 101, dealer: "Metro Electronics", price: 3650, minQty: 40, delivery: "5 Days", notes: "Free doorstep delivery + 2 yr warranty", status: "pending" },
  { id: 202, poolId: 101, dealer: "Sneha Wholesale", price: 3800, minQty: 35, delivery: "3 Days", notes: "Includes installation", status: "pending" },
  { id: 203, poolId: 102, dealer: "TechHub Distributors", price: 11800, minQty: 25, delivery: "4 Days", notes: "HDMI cable included", status: "pending" }
];
