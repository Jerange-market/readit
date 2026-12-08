export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 bg-gray-50 text-gray-900">
      
      {/* Header */}
      <h1 className="text-6xl font-extrabold tracking-tight mb-4">
        Read<span className="text-blue-600">It</span>
      </h1>
      <p className="text-xl text-gray-600 mb-12 text-center max-w-lg">
        Read the books behind the movies. Study high-school subjects. Discover new novels. 
      </p>

      {/* The Three Sections */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-4xl">
        
        <div className="p-8 bg-white border rounded-xl shadow-sm hover:shadow-md transition cursor-pointer">
          <h2 className="text-2xl font-bold mb-2">Entertainment</h2>
          <p className="text-gray-500">Read the book instead of watching the movie.</p>
        </div>

        <div className="p-8 bg-white border rounded-xl shadow-sm hover:shadow-md transition cursor-pointer">
          <h2 className="text-2xl font-bold mb-2">Education</h2>
          <p className="text-gray-500">High-school textbooks, notes, and practice.</p>
        </div>

        <div className="p-8 bg-white border rounded-xl shadow-sm hover:shadow-md transition cursor-pointer">
          <h2 className="text-2xl font-bold mb-2">Novels</h2>
          <p className="text-gray-500">Classic literature and user uploads.</p>
        </div>

      </div>
    </main>
  );
}