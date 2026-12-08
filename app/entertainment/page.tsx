import Link from "next/link";

// For now, we are using "mock data" to make it look real.
// In the future, we will get this from the database!
const mockBooks = [
  { id: 1, title: "Frankenstein", author: "Mary Shelley", movie: "1931 Film" },
  { id: 2, title: "Dracula", author: "Bram Stoker", movie: "1992 Film" },
  { id: 3, title: "The Jungle Book", author: "Rudyard Kipling", movie: "1967 Film" },
  { id: 4, title: "Pride and Prejudice", author: "Jane Austen", movie: "2005 Film" },
  { id: 5, title: "The Wizard of Oz", author: "L. Frank Baum", movie: "1939 Film" },
  { id: 6, title: "Dune", author: "Frank Herbert", movie: "2021 Film" },
];

export default function EntertainmentPage() {
  return (
    <main className="p-8 max-w-6xl mx-auto">
      <div className="mb-10">
        <h1 className="text-4xl font-bold mb-2">Entertainment</h1>
        <p className="text-gray-600 text-lg">Read the book instead of watching the movie.</p>
      </div>

      {/* The Book Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {mockBooks.map((book) => (
          <div key={book.id} className="bg-white border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition">
            {/* Fake Cover Image */}
            <div className="h-48 bg-blue-100 flex items-center justify-center text-blue-400 font-bold text-2xl">
              {book.title}
            </div>
            
            <div className="p-5">
              <h2 className="text-xl font-bold mb-1">{book.title}</h2>
              <p className="text-sm text-gray-500 mb-3">By {book.author}</p>
              
              <div className="inline-block bg-gray-100 text-gray-700 text-xs px-2 py-1 rounded mb-4">
                🎬 Inspired: {book.movie}
              </div>
              
              <button className="w-full bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition">
                 <Link href={`/entertainment/${book.id}`} className="block text-center w-full bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition">
                    Read Book
              </Link>
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}