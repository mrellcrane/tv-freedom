/**
 * Curated backdrop collections for TV Freedom's 4 selectable display modes:
 *  - landscapes (see wallpapers.ts)
 *  - museum: 18 verified Art Institute of Chicago public-domain landscape masterpieces
 *  - earth: Real-time NOAA GOES-18 (West) & GOES-19 (East) GeoColor satellite Earth imagery
 *  - living: Weather- & time-of-day-matched 2560x1440 landscapes paired with live canvas atmosphere
 */

export type BackdropMode = "landscapes" | "museum" | "earth" | "living" | "photos";

export interface MuseumArtwork {
  url: string;
  title: string;
  artist: string;
  year: string;
  museum: string;
  location: string;
}

export interface LiveEarthView {
  id: string;
  url: string;
  location: string;
  fit: "contain" | "cover";
  live: true;
}

export interface MoodLandscape {
  url: string;
  location: string;
  mood: "clear" | "cloudy" | "rain" | "snow" | "night";
}

function aicUrl(imageId: string): string {
  return `https://www.artic.edu/iiif/2/${imageId}/full/1686,/0/default.jpg`;
}

export const MUSEUM_ARTWORKS: MuseumArtwork[] = [
  {
    url: aicUrl("2d484387-2509-5e8e-2c43-22f9981972eb"),
    title: "A Sunday on La Grande Jatte",
    artist: "Georges Seurat",
    year: "1884",
    museum: "Art Institute of Chicago",
    location: "A Sunday on La Grande Jatte · Georges Seurat, 1884",
  },
  {
    url: aicUrl("b3974542-b9b4-7568-fc4b-966738f61d78"),
    title: "The Great Wave off Kanagawa",
    artist: "Katsushika Hokusai",
    year: "1831",
    museum: "Art Institute of Chicago",
    location: "The Great Wave off Kanagawa · Katsushika Hokusai, 1831",
  },
  {
    url: aicUrl("6644829f-f292-c5c4-a73c-0356a6fdbf0d"),
    title: "The Bedroom",
    artist: "Vincent van Gogh",
    year: "1889",
    museum: "Art Institute of Chicago",
    location: "The Bedroom · Vincent van Gogh, 1889",
  },
  {
    url: aicUrl("f8fd76e9-c396-5678-36ed-6a348c904d27"),
    title: "Paris Street; Rainy Day",
    artist: "Gustave Caillebotte",
    year: "1877",
    museum: "Art Institute of Chicago",
    location: "Paris Street; Rainy Day · Gustave Caillebotte, 1877",
  },
  {
    url: aicUrl("7a23ad22-2044-6d7d-6315-9b101dadc559"),
    title: "Water Lily Pond",
    artist: "Claude Monet",
    year: "1917–19",
    museum: "Art Institute of Chicago",
    location: "Water Lily Pond · Claude Monet, 1917–19",
  },
  {
    url: aicUrl("a38e2828-ec6f-ece1-a30f-70243449197b"),
    title: "Stacks of Wheat (End of Summer)",
    artist: "Claude Monet",
    year: "1890–91",
    museum: "Art Institute of Chicago",
    location: "Stacks of Wheat · Claude Monet, 1890–91",
  },
  {
    url: aicUrl("db94c894-a24c-c2e0-9db9-0506567a0152"),
    title: "Poppy Field (Giverny)",
    artist: "Claude Monet",
    year: "1890–91",
    museum: "Art Institute of Chicago",
    location: "Poppy Field (Giverny) · Claude Monet, 1890–91",
  },
  {
    url: aicUrl("827d02ef-6765-9728-c07e-52ad22b73fd3"),
    title: "Waterloo Bridge, Sunlight Effect",
    artist: "Claude Monet",
    year: "1903",
    museum: "Art Institute of Chicago",
    location: "Waterloo Bridge, Sunlight Effect · Claude Monet, 1903",
  },
  {
    url: aicUrl("6f61a6fc-dcd8-e801-0ad8-5f7e561d91b6"),
    title: "Waterloo Bridge, Gray Weather",
    artist: "Claude Monet",
    year: "1900",
    museum: "Art Institute of Chicago",
    location: "Waterloo Bridge, Gray Weather · Claude Monet, 1900",
  },
  {
    url: aicUrl("b0effb1c-ff23-bbaa-f809-9fd94e31c1a0"),
    title: "Cliff Walk at Pourville",
    artist: "Claude Monet",
    year: "1882",
    museum: "Art Institute of Chicago",
    location: "Cliff Walk at Pourville · Claude Monet, 1882",
  },
  {
    url: aicUrl("95be2572-b53d-8e7b-abc9-10eb48d4fa5d"),
    title: "The Beach at Sainte-Adresse",
    artist: "Claude Monet",
    year: "1867",
    museum: "Art Institute of Chicago",
    location: "The Beach at Sainte-Adresse · Claude Monet, 1867",
  },
  {
    url: aicUrl("0f1cc0e0-e42e-be16-3f71-2022da38cb93"),
    title: "Arrival of the Normandy Train",
    artist: "Claude Monet",
    year: "1877",
    museum: "Art Institute of Chicago",
    location: "Arrival of the Normandy Train · Claude Monet, 1877",
  },
  {
    url: aicUrl("66f95ea3-a11a-1cf4-6599-d0a49bb25744"),
    title: "On the Bank of the Seine, Bennecourt",
    artist: "Claude Monet",
    year: "1868",
    museum: "Art Institute of Chicago",
    location: "On the Bank of the Seine · Claude Monet, 1868",
  },
  {
    url: aicUrl("5dca7347-c6dc-24dd-d073-d705b9cdc575"),
    title: "The Herring Net",
    artist: "Winslow Homer",
    year: "1885",
    museum: "Art Institute of Chicago",
    location: "The Herring Net · Winslow Homer, 1885",
  },
  {
    url: aicUrl("50034c7f-ce51-00f1-430e-a6f7efc233fc"),
    title: "Nocturne: Blue and Gold",
    artist: "James McNeill Whistler",
    year: "1872",
    museum: "Art Institute of Chicago",
    location: "Nocturne: Blue and Gold · Whistler, 1872",
  },
  {
    url: aicUrl("564e2e3f-eb93-88a7-d265-8fea006facff"),
    title: "Valley of Aosta: Snowstorm & Avalanche",
    artist: "J. M. W. Turner",
    year: "1836–37",
    museum: "Art Institute of Chicago",
    location: "Valley of Aosta · J. M. W. Turner, 1837",
  },
  {
    url: aicUrl("d4ca6321-8656-3d3f-a362-2ee297b2b813"),
    title: "The Bay of Marseille, Seen from L'Estaque",
    artist: "Paul Cézanne",
    year: "c. 1885",
    museum: "Art Institute of Chicago",
    location: "The Bay of Marseille · Paul Cézanne, c. 1885",
  },
  {
    url: aicUrl("18092196-50ae-3ff1-9205-1b3110e966c3"),
    title: "Distant View of Niagara Falls",
    artist: "Thomas Cole",
    year: "1830",
    museum: "Art Institute of Chicago",
    location: "Distant View of Niagara Falls · Thomas Cole, 1830",
  },
];

export const LIVE_EARTH_VIEWS: LiveEarthView[] = [
  {
    id: "goes18_fd",
    url: "https://cdn.star.nesdis.noaa.gov/GOES18/ABI/FD/GEOCOLOR/1808x1808.jpg",
    location: "NOAA GOES-18 · Western Hemisphere · Live Satellite",
    fit: "contain",
    live: true,
  },
  {
    id: "goes18_conus",
    url: "https://cdn.star.nesdis.noaa.gov/GOES18/ABI/CONUS/GEOCOLOR/2500x1500.jpg",
    location: "NOAA GOES-18 · North America & Pacific · Live Satellite",
    fit: "cover",
    live: true,
  },
  {
    id: "goes19_fd",
    url: "https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/1808x1808.jpg",
    location: "NOAA GOES-19 · Americas & Atlantic · Live Satellite",
    fit: "contain",
    live: true,
  },
  {
    id: "goes19_conus",
    url: "https://cdn.star.nesdis.noaa.gov/GOES19/ABI/CONUS/GEOCOLOR/2500x1500.jpg",
    location: "NOAA GOES-19 · Continental US & Atlantic · Live Satellite",
    fit: "cover",
    live: true,
  },
];

export const MOOD_LANDSCAPES: MoodLandscape[] = [
  // Night / Starfields / Aurora
  {
    url: "https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Tromsø, Northern Norway",
    mood: "night",
  },
  {
    url: "https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Joshua Tree, California",
    mood: "night",
  },
  {
    url: "https://images.unsplash.com/photo-1507400492013-162706c8c05e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lofoten Islands, Norway",
    mood: "night",
  },
  {
    url: "https://images.unsplash.com/photo-1475274047050-1d0c0975c63e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Atacama Desert, Chile",
    mood: "night",
  },
  {
    url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Swiss Alps, Switzerland",
    mood: "night",
  },
  // Rain / Misty Forests / Waterfalls
  {
    url: "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Pacific Northwest, Oregon",
    mood: "rain",
  },
  {
    url: "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Redwood National Park, California",
    mood: "rain",
  },
  {
    url: "https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Multnomah Falls, Oregon",
    mood: "rain",
  },
  {
    url: "https://images.unsplash.com/photo-1504893524553-b855bce32c67?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Skógafoss, Southern Iceland",
    mood: "rain",
  },
  {
    url: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Olympic National Park, Washington",
    mood: "rain",
  },
  // Snow / Winter Peaks
  {
    url: "https://images.unsplash.com/photo-1491002052546-bf38f186af56?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lapland, Finland",
    mood: "snow",
  },
  {
    url: "https://images.unsplash.com/photo-1483921020237-2ff51e8e4b22?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Zermatt, Switzerland",
    mood: "snow",
  },
  {
    url: "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Himalayas, Nepal",
    mood: "snow",
  },
  {
    url: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Bernese Oberland, Switzerland",
    mood: "snow",
  },
  // Cloudy / Misty Ridges
  {
    url: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Blue Ridge Mountains, Virginia",
    mood: "cloudy",
  },
  {
    url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Kluane National Park, Yukon, Canada",
    mood: "cloudy",
  },
  {
    url: "https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Scottish Highlands, Scotland",
    mood: "cloudy",
  },
  {
    url: "https://images.unsplash.com/photo-1542224566-6e85f2e6772f?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Seceda Ridge, Dolomites, Italy",
    mood: "cloudy",
  },
  {
    url: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Pacific Coast, California",
    mood: "cloudy",
  },
  // Clear / Sunlit / Golden Hour
  {
    url: "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lago di Braies, Dolomites, Italy",
    mood: "clear",
  },
  {
    url: "https://images.unsplash.com/photo-1506748686214-e9df14d4d9d0?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Yosemite Valley, California",
    mood: "clear",
  },
  {
    url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "North Shore, Oahu, Hawaii",
    mood: "clear",
  },
  {
    url: "https://images.unsplash.com/photo-1493246507139-91e8fad9978e?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Moraine Lake, Banff, Canada",
    mood: "clear",
  },
  {
    url: "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=2560&h=1440&q=90",
    location: "Lake Como, Lombardy, Italy",
    mood: "clear",
  },
];
