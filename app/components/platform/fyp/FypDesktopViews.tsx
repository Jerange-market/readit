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

function FeedCard({
  book,
  saved,
  saving,
  onAdd,
  variant,
}: {
  book: FypViewBook;
  saved: boolean;
  saving: boolean;
  onAdd: (bookId: string) => void;
  variant: "windows" | "mac" | "linux";
}) {
  return (
    <article className={`${variant}-book-card`}>
      <div className={`${variant}-book-art`}>
        <Link href={`/works/${book.id}`} className={`${variant}-book-cover-link`} aria-label={`View ${book.title}`}>
          <PlatformBookCover book={book} className={`${variant}-book-cover`} sizes="(max-width: 1000px) 30vw, 210px" />
        </Link>
        {book.ratingCount > 0 && (
          <span className={`${variant}-card-rating`}>
            <FypGlyph name="star" className="h-3 w-3" filled />
            {book.ratingAvg.toFixed(1)}
          </span>
        )}
        <BookmarkButton
          book={book}
          saved={saved}
          saving={saving}
          onAdd={onAdd}
          className={`${variant}-card-bookmark`}
        />
      </div>
      <Link href={`/works/${book.id}`} className={`${variant}-book-title`}>{book.title}</Link>
      <p className={`${variant}-book-author`}>
        {book.author}
        {book.verified && <VerifiedBadge className="h-3 w-3" />}
      </p>
      {variant !== "mac" && (
        <div className={`${variant}-book-submeta`}>
          <span>{book.ratingCount > 0 ? `${book.ratingAvg.toFixed(1)} rating` : "New"}</span>
          <span>{book.likeCount.toLocaleString()} likes</span>
          {book.ttsAllowed && <span>Audio</span>}
        </div>
      )}
    </article>
  );
}

export function WindowsFypView({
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
    <main className="windows-fyp">
      <header className="windows-fyp-head">
        <div>
          <span className="windows-fyp-eyebrow">ReadIt · Home</span>
          <h1>Discover</h1>
          <p>Books ranked by reader likes, ratings and freshness.</p>
        </div>
        <div className="windows-pivot-tabs" role="tablist" aria-label="Discover filters">
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilter(item.id)}
                className={`windows-pivot-tab${active ? " is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {loading ? (
        <ViewLoading variant="windows" />
      ) : error ? (
        <ViewError variant="windows" error={error} onRetry={onRetry} />
      ) : !featured ? (
        <ViewEmpty variant="windows" />
      ) : (
        <>
          <section className="windows-featured-banner" aria-labelledby="windows-featured-title">
            <div className="windows-featured-texture" aria-hidden="true" />
            <Link href={`/works/${featured.id}`} className="windows-featured-cover-link" aria-label={`View ${featured.title}`}>
              <PlatformBookCover book={featured} className="windows-featured-cover" sizes="180px" />
            </Link>
            <div className="windows-featured-copy">
              <span className="windows-featured-badge">{featuredBadge}</span>
              <h2 id="windows-featured-title">
                <Link href={`/works/${featured.id}`}>{featured.title}</Link>
              </h2>
              <AuthorLine book={featured} className="windows-featured-author" />
              {featured.description && <p className="windows-featured-desc">{featured.description}</p>}
              <div className="windows-featured-actions">
                <Link href={`/works/${featured.id}/read`} className="windows-primary-button">
                  <FypGlyph name="play" className="h-4 w-4" filled />
                  Read now
                </Link>
                <Link href={`/works/${featured.id}`} className="windows-secondary-button">Details</Link>
                <BookmarkButton
                  book={featured}
                  saved={savedIds.has(featured.id)}
                  saving={savingId === featured.id}
                  onAdd={onAddToLibrary}
                  className="windows-featured-bookmark"
                />
              </div>
            </div>
            <aside className="windows-featured-stats" aria-label="Book statistics">
              <div>
                <span>Rank</span>
                <strong>#{featured.rank}</strong>
              </div>
              <div>
                <span>Rating</span>
                <strong>{featured.ratingCount > 0 ? featured.ratingAvg.toFixed(1) : "New"}</strong>
              </div>
              <div>
                <span>Likes</span>
                <strong>{featured.likeCount.toLocaleString()}</strong>
              </div>
              <div>
                <span>Audio</span>
                <strong>{featured.ttsAllowed ? "Yes" : "No"}</strong>
              </div>
            </aside>
          </section>

          <section className="windows-feed" aria-labelledby="windows-feed-title">
            <div className="windows-section-head">
              <div>
                <h2 id="windows-feed-title">More to explore</h2>
                <p>{totalFeedCount} {totalFeedCount === 1 ? "title" : "titles"} matching this view</p>
              </div>
              {totalFeedCount > 6 && (
                <button type="button" onClick={onToggleShowAll} className="windows-link-button">
                  {showAll ? "Show less" : `Show all ${totalFeedCount}`}
                  <FypGlyph name="arrow-right" className="h-4 w-4" />
                </button>
              )}
            </div>
            {feed.length > 0 ? (
              <div className="windows-book-grid">
                {feed.map((book) => (
                  <FeedCard
                    key={book.id}
                    book={book}
                    saved={savedIds.has(book.id)}
                    saving={savingId === book.id}
                    onAdd={onAddToLibrary}
                    variant="windows"
                  />
                ))}
              </div>
            ) : (
              <div className="windows-empty-inline">
                <p>No other titles in this view.</p>
                <Link href="/upload" className="windows-secondary-button">Publish a book</Link>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export function MacosFypView({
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
    <main className="mac-fyp">
      <header className="mac-fyp-head">
        <div>
          <span className="mac-fyp-kicker">For You</span>
          <h1>Discover</h1>
          <p>An editorial shelf of books ranked by the ReadIt community.</p>
        </div>
        <div className="mac-segmented" role="tablist" aria-label="Discover filters">
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilter(item.id)}
                className={`mac-segmented-item${active ? " is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {loading ? (
        <ViewLoading variant="macos" />
      ) : error ? (
        <ViewError variant="macos" error={error} onRetry={onRetry} />
      ) : !featured ? (
        <ViewEmpty variant="macos" />
      ) : (
        <>
          <section className="mac-featured" aria-labelledby="mac-featured-title">
            <div className="mac-featured-copy">
              <span className="mac-featured-badge">{featuredBadge}</span>
              <h2 id="mac-featured-title">
                <Link href={`/works/${featured.id}`}>{featured.title}</Link>
              </h2>
              <AuthorLine book={featured} className="mac-featured-author" />
              {featured.description && <p className="mac-featured-desc">{featured.description}</p>}
              <BookMeta book={featured} className="mac-featured-meta" />
              <div className="mac-featured-actions">
                <Link href={`/works/${featured.id}/read`} className="mac-primary-button">
                  <FypGlyph name="play" className="h-4 w-4" filled />
                  Read now
                </Link>
                <Link href={`/works/${featured.id}`} className="mac-secondary-button">View details</Link>
                <BookmarkButton
                  book={featured}
                  saved={savedIds.has(featured.id)}
                  saving={savingId === featured.id}
                  onAdd={onAddToLibrary}
                  className="mac-featured-bookmark"
                />
              </div>
            </div>
            <div className="mac-featured-art">
              <div className="mac-featured-backdrop" aria-hidden="true" />
              <Link href={`/works/${featured.id}`} aria-label={`View ${featured.title}`} className="mac-featured-cover-link">
                <PlatformBookCover book={featured} className="mac-featured-cover" sizes="260px" />
              </Link>
            </div>
          </section>

          <section className="mac-feed" aria-labelledby="mac-feed-title">
            <div className="mac-section-head">
              <h2 id="mac-feed-title">More to explore</h2>
              <span>{totalFeedCount} {totalFeedCount === 1 ? "title" : "titles"}</span>
              {totalFeedCount > 6 && (
                <button type="button" onClick={onToggleShowAll} className="mac-shelf-more">
                  {showAll ? "Show less" : "Show all"}
                  <FypGlyph name="arrow-right" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {feed.length > 0 ? (
              <div className="mac-book-grid">
                {feed.map((book) => (
                  <FeedCard
                    key={book.id}
                    book={book}
                    saved={savedIds.has(book.id)}
                    saving={savingId === book.id}
                    onAdd={onAddToLibrary}
                    variant="mac"
                  />
                ))}
              </div>
            ) : (
              <div className="mac-empty-inline">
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

export function LinuxFypView({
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
    <main className="linux-fyp">
      <header className="linux-fyp-head">
        <div>
          <span className="linux-fyp-kicker">ReadIt</span>
          <h1>Discover</h1>
          <p>Community books, ranked for your next reading session.</p>
        </div>
        <div className="linux-view-switcher" role="tablist" aria-label="Discover filters">
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilter(item.id)}
                className={`linux-view-switcher-item${active ? " is-active" : ""}`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {loading ? (
        <ViewLoading variant="linux" />
      ) : error ? (
        <ViewError variant="linux" error={error} onRetry={onRetry} />
      ) : !featured ? (
        <ViewEmpty variant="linux" />
      ) : (
        <>
          <section className="linux-featured-card" aria-labelledby="linux-featured-title">
            <Link href={`/works/${featured.id}`} aria-label={`View ${featured.title}`} className="linux-featured-cover-link">
              <PlatformBookCover book={featured} className="linux-featured-cover" sizes="150px" />
            </Link>
            <div className="linux-featured-copy">
              <span className="linux-featured-badge">{featuredBadge}</span>
              <h2 id="linux-featured-title">
                <Link href={`/works/${featured.id}`}>{featured.title}</Link>
              </h2>
              <AuthorLine book={featured} className="linux-featured-author" />
              {featured.description && <p className="linux-featured-desc">{featured.description}</p>}
              <BookMeta book={featured} className="linux-featured-meta" />
              <div className="linux-featured-actions">
                <Link href={`/works/${featured.id}/read`} className="linux-suggested-action">
                  <FypGlyph name="play" className="h-4 w-4" filled />
                  Read now
                </Link>
                <Link href={`/works/${featured.id}`} className="linux-flat-action">Details</Link>
                <BookmarkButton
                  book={featured}
                  saved={savedIds.has(featured.id)}
                  saving={savingId === featured.id}
                  onAdd={onAddToLibrary}
                  className="linux-featured-bookmark"
                />
              </div>
            </div>
          </section>

          <section className="linux-feed" aria-labelledby="linux-feed-title">
            <div className="linux-section-head">
              <h2 id="linux-feed-title">More to explore</h2>
              {totalFeedCount > 6 && (
                <button type="button" onClick={onToggleShowAll} className="linux-flat-action">
                  {showAll ? "Show less" : "Show all"}
                </button>
              )}
            </div>
            {feed.length > 0 ? (
              <div className="linux-book-grid">
                {feed.map((book) => (
                  <FeedCard
                    key={book.id}
                    book={book}
                    saved={savedIds.has(book.id)}
                    saving={savingId === book.id}
                    onAdd={onAddToLibrary}
                    variant="linux"
                  />
                ))}
              </div>
            ) : (
              <div className="linux-empty-inline">
                <p>No other titles in this view.</p>
                <Link href="/upload" className="linux-flat-action">Publish a book</Link>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
