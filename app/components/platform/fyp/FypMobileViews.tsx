"use client";

import Link from "next/link";
import VerifiedBadge from "../../VerifiedBadge";
import {
  BookMeta,
  BookmarkButton,
  FypGlyph,
  PlatformBookCover,
  ViewEmpty,
  ViewError,
  ViewLoading,
  type FypPlatformViewProps,
  type FypViewBook,
} from "./FypViewShared";

function AuthorLine({ book, className = "" }: { book: FypViewBook; className?: string }) {
  return (
    <div className={`fyp-author-line ${className}`.trim()}>
      <span>{book.author}</span>
      {book.verified && <VerifiedBadge className="h-3.5 w-3.5" />}
      {book.username && (
        <Link href={`/u/${encodeURIComponent(book.username)}`} className="fyp-author-handle">
          @{book.username}
        </Link>
      )}
    </div>
  );
}

export function AndroidFypView({
  filters,
  filter,
  featuredBadge,
  featured,
  feed,
  totalFeedCount,
  showAll,
  loading,
  error,
  savedIds,
  savingId,
  onFilter,
  onToggleShowAll,
  onAddToLibrary,
  onRetry,
}: FypPlatformViewProps) {
  return (
    <main className="android-fyp">
      <header className="android-fyp-head">
        <span className="android-fyp-eyebrow">For you</span>
        <h1>Discover your next read</h1>
        <p>Fresh community books, ranked by readers like you.</p>
      </header>

      <div className="android-chip-row" role="tablist" aria-label="Discover filters">
        {filters.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFilter(item.id)}
              className={`android-chip${active ? " is-active" : ""}`}
            >
              <FypGlyph name={item.icon} filled={active} />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <ViewLoading variant="android" />
      ) : error ? (
        <ViewError variant="android" error={error} onRetry={onRetry} />
      ) : !featured ? (
        <ViewEmpty variant="android" />
      ) : (
        <>
          <section className="android-featured-card" aria-labelledby="android-featured-title">
            <div className="android-featured-glow" aria-hidden="true" />
            <Link href={`/works/${featured.id}`} className="android-featured-cover-link" aria-label={`View ${featured.title}`}>
              <PlatformBookCover book={featured} className="android-featured-cover" sizes="132px" />
            </Link>
            <div className="android-featured-copy">
              <span className="android-featured-badge">{featuredBadge}</span>
              <h2 id="android-featured-title">
                <Link href={`/works/${featured.id}`}>{featured.title}</Link>
              </h2>
              <AuthorLine book={featured} />
              {featured.description && <p className="android-featured-desc">{featured.description}</p>}
              <BookMeta book={featured} className="android-featured-meta" />
              <div className="android-featured-actions">
                <Link href={`/works/${featured.id}/read`} className="android-filled-button">
                  <FypGlyph name="play" className="h-4 w-4" filled />
                  Read now
                </Link>
                <Link href={`/works/${featured.id}`} className="android-tonal-button">
                  Details
                </Link>
                <BookmarkButton
                  book={featured}
                  saved={savedIds.has(featured.id)}
                  saving={savingId === featured.id}
                  onAdd={onAddToLibrary}
                  className="android-bookmark-button"
                />
              </div>
            </div>
          </section>

          <section className="android-feed" aria-labelledby="android-feed-title">
            <div className="android-section-head">
              <div>
                <h2 id="android-feed-title">More to explore</h2>
                <p>{totalFeedCount} {totalFeedCount === 1 ? "title" : "titles"} in this view</p>
              </div>
              {totalFeedCount > 6 && (
                <button type="button" onClick={onToggleShowAll} className="android-text-action">
                  {showAll ? "Show less" : "Show all"}
                </button>
              )}
            </div>

            {feed.length > 0 ? (
              <div className="android-book-list">
                {feed.map((book) => {
                  const saved = savedIds.has(book.id);
                  return (
                    <article key={book.id} className="android-book-row">
                      <Link href={`/works/${book.id}`} className="android-row-cover-link" aria-label={`View ${book.title}`}>
                        <PlatformBookCover book={book} className="android-row-cover" sizes="72px" />
                      </Link>
                      <div className="android-row-copy">
                        <Link href={`/works/${book.id}`} className="android-row-title">{book.title}</Link>
                        <AuthorLine book={book} className="android-row-author" />
                        <BookMeta book={book} className="android-row-meta" />
                      </div>
                      <BookmarkButton
                        book={book}
                        saved={saved}
                        saving={savingId === book.id}
                        onAdd={onAddToLibrary}
                        className="android-row-bookmark"
                      />
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="android-empty-inline">
                <p>No other titles in this view.</p>
                <Link href="/upload">Publish a book</Link>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export function IosFypView({
  filters,
  filter,
  featuredBadge,
  featured,
  feed,
  totalFeedCount,
  showAll,
  loading,
  error,
  savedIds,
  savingId,
  onFilter,
  onToggleShowAll,
  onAddToLibrary,
  onRetry,
}: FypPlatformViewProps) {
  return (
    <main className="ios-fyp">
      <header className="ios-fyp-head">
        <p>For You</p>
        <h1>Discover</h1>
      </header>

      <div className="ios-segmented" role="tablist" aria-label="Discover filters">
        {filters.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFilter(item.id)}
              className={`ios-segmented-item${active ? " is-active" : ""}`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <ViewLoading variant="ios" />
      ) : error ? (
        <ViewError variant="ios" error={error} onRetry={onRetry} />
      ) : !featured ? (
        <ViewEmpty variant="ios" />
      ) : (
        <>
          <section className="ios-featured-card" aria-labelledby="ios-featured-title">
            <div className="ios-featured-art" aria-hidden="true">
              <PlatformBookCover book={featured} className="ios-featured-art-cover" sizes="320px" />
              <div className="ios-featured-art-veil" />
            </div>
            <div className="ios-featured-copy">
              <span className="ios-featured-badge">{featuredBadge}</span>
              <h2 id="ios-featured-title">
                <Link href={`/works/${featured.id}`}>{featured.title}</Link>
              </h2>
              <AuthorLine book={featured} className="ios-featured-author" />
              {featured.description && <p className="ios-featured-desc">{featured.description}</p>}
              <div className="ios-featured-footer">
                <BookMeta book={featured} className="ios-featured-meta" />
                <div className="ios-featured-actions">
                  <BookmarkButton
                    book={featured}
                    saved={savedIds.has(featured.id)}
                    saving={savingId === featured.id}
                    onAdd={onAddToLibrary}
                    className="ios-circle-button"
                  />
                  <Link href={`/works/${featured.id}/read`} className="ios-pill-button">
                    <FypGlyph name="play" className="h-4 w-4" filled />
                    Read
                  </Link>
                </div>
              </div>
            </div>
          </section>

          <section className="ios-shelf" aria-labelledby="ios-shelf-title">
            <div className="ios-shelf-head">
              <h2 id="ios-shelf-title">More to explore</h2>
              {totalFeedCount > 6 && (
                <button type="button" onClick={onToggleShowAll} className="ios-shelf-more">
                  {showAll ? "Show less" : "Show all"}
                  <span aria-hidden="true"> ›</span>
                </button>
              )}
            </div>
            {feed.length > 0 ? (
              <div className={`ios-shelf-track${showAll ? " is-expanded" : ""}`}>
                {feed.map((book) => {
                  const saved = savedIds.has(book.id);
                  return (
                    <article key={book.id} className="ios-book-card">
                      <div className="ios-book-art">
                        <Link href={`/works/${book.id}`} aria-label={`View ${book.title}`} className="ios-book-cover-link">
                          <PlatformBookCover book={book} className="ios-book-cover" sizes="(max-width: 720px) 42vw, 160px" />
                        </Link>
                        {book.ratingCount > 0 && (
                          <span className="ios-rating-chip">
                            <FypGlyphInlineStar />
                            {book.ratingAvg.toFixed(1)}
                          </span>
                        )}
                        <BookmarkButton
                          book={book}
                          saved={saved}
                          saving={savingId === book.id}
                          onAdd={onAddToLibrary}
                          className="ios-book-card-bookmark"
                        />
                      </div>
                      <Link href={`/works/${book.id}`} className="ios-book-title">{book.title}</Link>
                      <p className="ios-book-author">{book.author}</p>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="ios-empty-inline">
                <p>No other titles in this view.</p>
                <Link href="/upload">Publish a book</Link>
              </div>
            )}
          </section>
          <p className="ios-fyp-end">That&apos;s everything ranked for you right now.</p>
        </>
      )}
    </main>
  );
}

function FypGlyphInlineStar() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-2.5 w-2.5" aria-hidden="true">
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z" />
    </svg>
  );
}
