import * as React from 'react'
import { videoSections } from './videoLibraryData.js'
import './VideoLibraryPage.css'

const feedUrl = import.meta.env.VITE_HENRY_VIDEO_FEED_URL
const watchUrl = (id) => 'https://www.youtube.com/watch?v=' + id

function isVideo(video) {
  return video && typeof video.title === 'string' && video.title.trim() &&
    typeof video.id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(video.id)
}

export default function VideoLibraryPage() {
  const [playlistVideos, setPlaylistVideos] = React.useState({})
  const [playing, setPlaying] = React.useState(null)
  const dialogRef = React.useRef(null)

  React.useEffect(() => {
    const previousTitle = document.title
    document.title = 'Video Library | HENRY Technologies'
    return () => { document.title = previousTitle }
  }, [])

  React.useEffect(() => {
    if (!feedUrl) return
    const controller = new AbortController()

    async function refreshPlaylists() {
      try {
        const response = await fetch(feedUrl, { signal: controller.signal, credentials: 'omit' })
        if (!response.ok) return
        const feed = await response.json()
        const updates = {}
        for (const { id } of videoSections) {
          if (Array.isArray(feed?.[id]) && feed[id].every(isVideo)) updates[id] = feed[id]
        }
        if (!controller.signal.aborted) setPlaylistVideos(updates)
      } catch {
        // The bundled catalog stays usable if the optional feed is unavailable.
      }
    }

    refreshPlaylists()
    return () => controller.abort()
  }, [])

  React.useEffect(() => {
    if (playing && !dialogRef.current.open) dialogRef.current.showModal()
  }, [playing])

  function openVideo(event, video) {
    // Preserve browser shortcuts and the normal link in browsers without dialogs.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        typeof dialogRef.current?.showModal !== 'function') return
    event.preventDefault()
    setPlaying(video)
  }

  return (
    <main className="hvl" aria-labelledby="hvl-title">
      <div className="hvl-hero">
        <div className="hvl-wrap">
          <h1 id="hvl-title">HENRY Video Library</h1>
          <p>Watch Hank and HENRY SnapShot in action on the factory floor.</p>
          <nav className="hvl-jumps" aria-label="Video categories">
            {videoSections.map(({ id, title }) => <a href={'#' + id} key={id}>{title}</a>)}
          </nav>
        </div>
      </div>

      <div className="hvl-wrap hvl-sections">
        {videoSections.map((section) => {
          const videos = playlistVideos[section.id] ?? section.videos
          const headingId = 'hvl-heading-' + section.id
          return (
            <section className="hvl-section" id={section.id} key={section.id} aria-labelledby={headingId}>
              <div className="hvl-section-head">
                <h2 id={headingId}>{section.title}</h2>
                <span>{videos.length} {videos.length === 1 ? 'video' : 'videos'}</span>
              </div>
              {videos.length === 0 ? <p>No videos in this playlist yet.</p> : (
                <ul className="hvl-grid">
                  {videos.map((video) => (
                    <li key={video.id}>
                      <a className="hvl-card" href={watchUrl(video.id)} target="_blank"
                        rel="noopener noreferrer" aria-label={'Play ' + video.title} aria-haspopup="dialog"
                        onClick={(event) => openVideo(event, video)}>
                        <span className="hvl-poster">
                          <img src={'https://i.ytimg.com/vi/' + video.id + '/hqdefault.jpg'}
                            alt="" loading="lazy" decoding="async" width="480" height="360"
                            onError={(event) => { event.currentTarget.hidden = true }} />
                          <span className="hvl-play-icon" aria-hidden="true" />
                        </span>
                        <span className="hvl-card-title">{video.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      <dialog className="hvl-dialog" ref={dialogRef} aria-labelledby="hvl-player-title"
        onClose={() => setPlaying(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}>
        {playing && (
          <div className="hvl-player">
            <div className="hvl-player-head">
              <h2 id="hvl-player-title">{playing.title}</h2>
              <button type="button" onClick={() => dialogRef.current.close()} aria-label="Close video">Close</button>
            </div>
            <iframe key={playing.id} title={playing.title}
              src={'https://www.youtube-nocookie.com/embed/' + playing.id + '?autoplay=1&playsinline=1'}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            <a className="hvl-watch" href={watchUrl(playing.id)} target="_blank" rel="noopener noreferrer">
              Watch on YouTube <span aria-hidden="true">↗</span>
            </a>
          </div>
        )}
      </dialog>
    </main>
  )
}
