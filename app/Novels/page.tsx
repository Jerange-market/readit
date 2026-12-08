import Link from "next/link";

const mockNovels = [
  { id: 101, title: "Pride and Prejudice", author: "Jane Austen" },
  { id: 102, title: "Moby Dick", author: "Herman Melville" },
  { id: 103, title: "1984", author: "George Orwell" },
];

export default function NovelsPage() {
  return (
    <main className="p-8 max-w-6xl mx-auto">
      <div className="mb-10 flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-bold mb-2">Novels</h1>
          <p className="text-gray-600 text-lg">Classic literature and user uploads.</p>
        </div>
        <button className="bg-gray-900 text-white px-6 py-2 rounded-lg font-medium hover:bg-gray-800 transition">
          + Upload Book
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {mockNovels.map((book) => (
          <div key={book.id} className="bg-white border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition flex flex-col">
            <div className="h-48 bg-green-100 flex items-center justify-center text-green-600 font-bold text-2xl p-4 text-center">
              {book.title}
            </div>
            <div className="p-5 flex flex-col flex-grow">
              <h2 className="text-xl font-bold mb-1">{book.title}</h2>
              <p className="text-sm text-gray-500 mb-4 flex-grow">By {book.author}</p>
              <button className="w-full bg-green-600 text-white py-2 rounded-lg font-medium hover:bg-green-700 transition">
                Read Novel
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}