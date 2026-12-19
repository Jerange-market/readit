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

type DemoBookSeed = [id: string, title: string, author: string, description: string];

const demoBookSeeds: Record<string, DemoBookSeed[]> = {
  samples: [
    ["sample-blue-harbor", "Letters from Blue Harbor", "Callum Reed", "A collection of letters about friendship, distance, and starting again."],
    ["sample-midnight-radio", "Midnight Radio Club", "Parker Wynn", "Three friends revive a tiny radio station and discover a city of night owls."],
    ["sample-summer-rewind", "Summer Rewind", "Ruby Lane", "A neighborhood book club brings old friends together for one last summer."],
    ["sample-stage-left", "Stage Left", "Devon Price", "A backstage mix-up turns a small community play into a very big adventure."],
    ["sample-soundtrack-city", "The Soundtrack City", "Keira James", "A street musician follows a melody through the stories of her busy city."],
    ["sample-last-show", "The Last Show at the Rialto", "Miles Bennett", "The staff of a beloved old theater plan one unforgettable closing night."],
    ["sample-comet-cafe", "The Comet Cafe", "Asha Brooks", "A late-night cafe becomes the unlikely meeting point for aspiring performers."],
    ["sample-dancing-in-rain", "Dancing in the Rain Room", "Luca Moore", "A dance class in a converted warehouse helps its members find their rhythm."],
    ["sample-camera-one", "Camera One", "Harper Stone", "A young photographer loses her favorite camera and finds a more surprising story instead."],
    ["sample-melody-market", "Melody at the Market", "Nia Fletcher", "A weekend market comes alive when its vendors form an impromptu music group."],
    ["sample-posters-on-wall", "Posters on the Wall", "Felix Carter", "A box of concert posters sends a graphic designer through decades of music."],
    ["sample-dress-rehearsal", "Dress Rehearsal", "Zara Flynn", "One chaotic rehearsal tests a cast's patience, teamwork, and sense of humor."],
    ["sample-greenroom", "The Green Room Promise", "Evan Brooks", "Two actors make a pact to support each other's dreams before opening night."],
    ["sample-neon-courtyard", "Neon in the Courtyard", "Maya Cruz", "An outdoor art fair gives apartment neighbors a reason to become friends."],
    ["sample-song-for-station", "A Song for Station Street", "Noah Grant", "A songwriter collects the sounds of a train station for a new album."],
    ["sample-every-seat", "Every Seat Tells a Story", "Tess Harper", "A theater usher imagines the lives of the people who return every week."],
    ["sample-weekend-encore", "Weekend Encore", "Andre Miles", "A retired band agrees to one more performance at their old neighborhood hall."],
    ["sample-costume-box", "The Costume Box", "Daisy King", "A box of stage costumes inspires a young designer to create a show of her own."],
    ["sample-starlight-screening", "Starlight Screening", "Jordan Wells", "A rooftop story night becomes a celebration of the whole block."],
    ["sample-mic-check", "Mic Check at Dawn", "Laila Ford", "A morning podcast team finds unexpected stories before the city wakes up."],
  ],
};

const coverGradients = [
  "linear-gradient(145deg, #1e3a8a, #1d4ed8 48%, #0f172a)",
  "linear-gradient(145deg, #0e7490, #1d4ed8 55%, #08162b)",
  "linear-gradient(145deg, #312e81, #4f46e5 52%, #0b1120)",
  "linear-gradient(145deg, #155e75, #0369a1 50%, #0f172a)",
  "linear-gradient(145deg, #1e40af, #4338ca 52%, #090f1f)",
  "linear-gradient(145deg, #6d28d9, #2563eb 55%, #0b1120)",
  "linear-gradient(145deg, #0f766e, #0e7490 48%, #071426)",
  "linear-gradient(145deg, #7e22ce, #1d4ed8 55%, #08162b)",
];

export const demoBooks: DemoBook[] = Object.entries(demoBookSeeds).flatMap(([section, seeds]) =>
  seeds.map(([id, title, author, description], index) => ({
    id,
    title,
    author_display: author,
    description,
    cover_url: null,
    rating_avg: Number((4.1 + ((index * 7) % 9) / 10).toFixed(1)),
    rating_count: 38 + ((index * 17) % 120),
    like_count: 24 + ((index * 23) % 140),
    tts_allowed: true,
    section,
    demo: true as const,
    cover_gradient: coverGradients[index % coverGradients.length],
  }))
);
