import DemoBookGrid from "../components/DemoBookGrid";
import { demoBooks } from "../demoBooks";

const subjects = [
  { id: "physics", name: "Physics", icon: "⚛️" },
  { id: "math", name: "Mathematics", icon: "📐" },
  { id: "english", name: "English", icon: "📚" },
  { id: "chemistry", name: "Chemistry", icon: "🧪" },
  { id: "biology", name: "Biology", icon: "🧬" },
];

export default function EducationPage() {
  const sampleBooks = process.env.NODE_ENV === "development"
    ? demoBooks.filter((book) => book.section === "education")
    : [];

  return (
    <main className="p-8 max-w-6xl mx-auto">
      <div className="mb-10">
        <h1 className="text-4xl font-bold mb-2">Education</h1>
        <p className="text-gray-600 text-lg">High-school subjects, textbooks, and notes.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
        {subjects.map((subject) => (
          <div key={subject.id} className="bg-white border rounded-xl p-8 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col items-center justify-center text-center">
            <span className="text-5xl mb-4">{subject.icon}</span>
            <h2 className="text-2xl font-bold">{subject.name}</h2>
          </div>
        ))}
      </div>
      <DemoBookGrid title="Sample education books" books={sampleBooks} />
    </main>
  );
}