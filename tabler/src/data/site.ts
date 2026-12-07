// Przykładowe dane tylko do prezentacji interfejsu. Docelowo zastąpisz je zapytaniami do API / bazy.

export type Status = "Published" | "Draft";

export const pageItems = [
  { name: "Home", slug: "home", status: "Published" as Status, icon: "home", updated: "Today" },
  { name: "About", slug: "about", status: "Published" as Status, icon: "info", updated: "Nov 14, 2026" },
  { name: "Packages", slug: "packages", status: "Draft" as Status, icon: "plane", updated: "Nov 13, 2026" },
  { name: "Services", slug: "services", status: "Published" as Status, icon: "sparkles", updated: "Nov 12, 2026" },
  { name: "Gallery", slug: "gallery", status: "Published" as Status, icon: "image", updated: "Nov 12, 2026" },
  { name: "Blog", slug: "blog", status: "Draft" as Status, icon: "file", updated: "Nov 10, 2026" },
  { name: "Contact", slug: "contact", status: "Published" as Status, icon: "mail", updated: "Nov 8, 2026" },
];

export const packages = [
  { id: "summer-in-the-alps", name: "Summer in the Alps", destination: "Austria · Switzerland", days: 7, price: 1490, status: "Published" as Status, updated: "Today", category: "Mountains", tagline: "Seven days of lakes, peaks and scenic mountain trains" },
  { id: "coastal-escapes-croatia", name: "Coastal Escapes: Croatia", destination: "Croatia", days: 5, price: 1090, status: "Published" as Status, updated: "Nov 12, 2026", category: "Beach", tagline: "Island hopping along the Dalmatian coast" },
  { id: "northern-lights-weekend", name: "Northern Lights Weekend", destination: "Norway", days: 4, price: 1290, status: "Draft" as Status, updated: "Nov 9, 2026", category: "City breaks", tagline: "Chase the aurora above Tromsø" },
  { id: "tuscany-slow-travel", name: "Tuscany Slow Travel", destination: "Italy", days: 8, price: 1640, status: "Published" as Status, updated: "Nov 5, 2026", category: "Culture", tagline: "Vineyards, hill towns and long lunches" },
];

export const posts = [
  { id: "coastal-escapes", title: "Coastal escapes: 7 hidden beaches", category: "Destinations", author: "Administrator", date: "Nov 11, 2026", status: "Published" as Status },
  { id: "pack-for-the-alps", title: "How to pack for the Alps in summer", category: "Travel tips", author: "Anna Nowak", date: "Nov 8, 2026", status: "Published" as Status },
  { id: "winter-city-breaks", title: "Winter city breaks worth the cold", category: "Inspiration", author: "Marek Lis", date: "Nov 3, 2026", status: "Draft" as Status },
  { id: "slow-travel-tuscany", title: "Slow travel in Tuscany: a local's guide", category: "Destinations", author: "Anna Nowak", date: "Oct 28, 2026", status: "Draft" as Status },
];

export const authors = ["Administrator", "Anna Nowak", "Marek Lis"];

export const activity = [
  { title: "Summer in the Alps", detail: "Package updated", time: "Today, 10:42 AM", initials: "PA", color: "violet", type: "Packages", href: "/pages/packages/summer-in-the-alps" },
  { title: "About page", detail: "Page published", time: "Yesterday, 4:18 PM", initials: "AB", color: "blue", type: "Pages", href: "/pages/about" },
  { title: "Coastal escapes", detail: "Blog post created", time: "Yesterday, 1:06 PM", initials: "CE", color: "teal", type: "Blog", href: "/pages/blog/coastal-escapes" },
  { title: "Gallery", detail: "4 images added", time: "Nov 12, 2026", initials: "GL", color: "orange", type: "Media", href: "/pages/gallery" },
  { title: "Tuscany Slow Travel", detail: "Package published", time: "Nov 5, 2026", initials: "TS", color: "violet", type: "Packages", href: "/pages/packages/tuscany-slow-travel" },
  { title: "Contact page", detail: "Opening hours changed", time: "Nov 8, 2026", initials: "CO", color: "blue", type: "Pages", href: "/pages/contact" },
  { title: "Winter city breaks", detail: "Blog draft saved", time: "Nov 3, 2026", initials: "WC", color: "teal", type: "Blog", href: "/pages/blog/winter-city-breaks" },
  { title: "Media library", detail: "6 files uploaded", time: "Oct 30, 2026", initials: "ML", color: "orange", type: "Media", href: "/media" },
];

export const tones: Record<string, string> = {
  violet: "bg-[#302a4b] text-[#c5b5ff]",
  blue: "bg-[#203c58] text-[#8ec8ff]",
  teal: "bg-[#1b4141] text-[#81ded0]",
  orange: "bg-[#493729] text-[#f1bd83]",
};

const pairs = [
  ["#1f4f5c", "#36c6c0"],
  ["#3a2f63", "#8b6cf0"],
  ["#5a3a22", "#f1a45b"],
  ["#1f3f66", "#4f9bf0"],
  ["#244a3b", "#35c58b"],
  ["#5c2a44", "#e86aa0"],
];
export const tile = (i: number) => {
  const [a, b] = pairs[i % pairs.length];
  return `background:linear-gradient(135deg,${a},${b})`;
};

export const media = [
  { name: "alps-lake-sunrise.jpg", size: "2.4 MB", dim: "3840 × 2160", date: "Nov 12, 2026", type: "Images", alt: "Sunrise over an alpine lake" },
  { name: "hallstatt-village.jpg", size: "1.9 MB", dim: "3200 × 2133", date: "Nov 12, 2026", type: "Images", alt: "Hallstatt village at dusk" },
  { name: "adriatic-coast.jpg", size: "2.8 MB", dim: "4000 × 2667", date: "Nov 12, 2026", type: "Images", alt: "Adriatic coastline from above" },
  { name: "dubrovnik-walls.jpg", size: "1.6 MB", dim: "3000 × 2000", date: "Nov 12, 2026", type: "Images", alt: "Dubrovnik city walls" },
  { name: "tuscany-hills.jpg", size: "3.1 MB", dim: "4200 × 2800", date: "Nov 5, 2026", type: "Images", alt: "Rolling hills of Tuscany" },
  { name: "tromso-aurora.jpg", size: "2.2 MB", dim: "3600 × 2400", date: "Nov 9, 2026", type: "Images", alt: "Aurora above Tromsø" },
  { name: "train-glacier-express.jpg", size: "2.0 MB", dim: "3500 × 2333", date: "Oct 30, 2026", type: "Images", alt: "Glacier Express crossing a viaduct" },
  { name: "team-photo.jpg", size: "1.2 MB", dim: "2400 × 1600", date: "Oct 30, 2026", type: "Images", alt: "The Traveland team" },
  { name: "hero-home.jpg", size: "3.4 MB", dim: "5000 × 2812", date: "Oct 21, 2026", type: "Images", alt: "Travellers at a mountain viewpoint" },
  { name: "logo-traveland.png", size: "48 KB", dim: "512 × 512", date: "Oct 2, 2026", type: "Images", alt: "Traveland logo" },
  { name: "terms-and-conditions.pdf", size: "320 KB", dim: "—", date: "Sep 18, 2026", type: "Documents", alt: "" },
  { name: "catalogue-2026.pdf", size: "8.7 MB", dim: "—", date: "Sep 10, 2026", type: "Documents", alt: "" },
];
