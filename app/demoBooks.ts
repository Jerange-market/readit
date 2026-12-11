export type DemoBook = {
  id: string;
  title: string;
  author_display: string | null;
  description: string | null;
  cover_url: string | null;
  rating_avg: number;
  rating_count: number;
  like_count: number;
  tts_allowed: boolean;
  section: string | null;
  demo: true;
  cover_gradient: string;
};

export const demoBooks: DemoBook[] = [
  {
    id: "sample-ember-atlas",
    title: "The Ember Atlas",
    author_display: "Mira North",
    description: "A cartographer follows a trail of strange lights across a changing land.",
    cover_url: null,
    rating_avg: 4.8,
    rating_count: 126,
    like_count: 94,
    tts_allowed: true,
    section: "novels",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #f3a24e, #8b3e31 56%, #271e3e)",
  },
  {
    id: "sample-echoes-snow",
    title: "Echoes in the Snow",
    author_display: "Julian Marrow",
    description: "A quiet mystery unfolds in a mountain town after the first winter storm.",
    cover_url: null,
    rating_avg: 4.5,
    rating_count: 82,
    like_count: 71,
    tts_allowed: true,
    section: "novels",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #d6e5ec, #5b7a91 55%, #27394f)",
  },
  {
    id: "sample-quiet-algorithm",
    title: "The Quiet Algorithm",
    author_display: "Rhea Sol",
    description: "An approachable introduction to patterns, logic, and everyday computing.",
    cover_url: null,
    rating_avg: 4.7,
    rating_count: 59,
    like_count: 43,
    tts_allowed: true,
    section: "education",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #9bd4c8, #337a83 58%, #1d4055)",
  },
  {
    id: "sample-garden-time",
    title: "A Garden Beyond Time",
    author_display: "Imani Frost",
    description: "Two strangers find a greenhouse where every plant remembers a story.",
    cover_url: null,
    rating_avg: 4.9,
    rating_count: 144,
    like_count: 118,
    tts_allowed: true,
    section: "novels",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #9dbd75, #406b52 55%, #293849)",
  },
  {
    id: "sample-blue-harbor",
    title: "Letters from Blue Harbor",
    author_display: "Callum Reed",
    description: "A collection of letters about friendship, distance, and starting again.",
    cover_url: null,
    rating_avg: 4.4,
    rating_count: 68,
    like_count: 52,
    tts_allowed: false,
    section: "entertainment",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #7ec5d1, #276b8a 55%, #24375b)",
  },
  {
    id: "sample-inner-sky",
    title: "Maps of the Inner Sky",
    author_display: "Niko Vale",
    description: "Short reflections on creativity, memory, and the places we call home.",
    cover_url: null,
    rating_avg: 4.2,
    rating_count: 41,
    like_count: 36,
    tts_allowed: true,
    section: "novels",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #bda7df, #65518c 55%, #30294e)",
  },
  {
    id: "sample-small-wonders",
    title: "Small Wonders of Physics",
    author_display: "Sela Wynn",
    description: "Simple explanations of the forces and discoveries that shape our world.",
    cover_url: null,
    rating_avg: 4.6,
    rating_count: 73,
    like_count: 61,
    tts_allowed: true,
    section: "education",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #f2c65f, #d27138 58%, #703c50)",
  },
  {
    id: "sample-clockwork-orchard",
    title: "The Clockwork Orchard",
    author_display: "Mara Linden",
    description: "A young inventor discovers an old orchard that runs on impossible machinery.",
    cover_url: null,
    rating_avg: 4.3,
    rating_count: 50,
    like_count: 47,
    tts_allowed: true,
    section: "novels",
    demo: true,
    cover_gradient: "linear-gradient(145deg, #e1a97b, #9b5b4f 55%, #394c50)",
  },
];
