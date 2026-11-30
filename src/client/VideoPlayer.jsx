import { Icon } from './icons.jsx';
import { isBilibiliEmbed } from '../video.js';

export function VideoPlayer({ embed, playerUrl, openExternalLink }) {
  return isBilibiliEmbed(embed)
    ? <BilibiliPlayer embed={embed} openExternalLink={openExternalLink} />
    : <YouTubePlayer embed={embed} playerUrl={playerUrl} openExternalLink={openExternalLink} />;
}

function handleExternalClick(event, url, openExternalLink) {
  if (!openExternalLink) return;
  event.preventDefault();
  void openExternalLink(url);
}

function BilibiliPlayer({ embed, openExternalLink }) {
  const params = new URL(embed).searchParams;
  const part = Number(params.get('p')) || 1;
  const watchUrl = `https://www.bilibili.com/video/${params.get('bvid')}/${part > 1 ? `?p=${part}` : ''}`;
  return (
    <div style={{ marginBottom: 26 }}>
      <iframe
        className="qrs-video-frame"
        src={embed}
        title="哔哩哔哩视频播放器"
        loading="lazy"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        style={{ marginBottom: 8 }}
      />
      <a
        className="qmrss-btn"
        href={watchUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => handleExternalClick(event, watchUrl, openExternalLink)}
      >
        <Icon name="external-link" size={16} />在 B 站打开
      </a>
    </div>
  );
}

function YouTubePlayer({ embed, playerUrl, openExternalLink }) {
  const watchUrl = `https://www.youtube.com/watch?v=${new URL(embed).pathname.split('/').pop()}`;
  return (
    <div style={{ marginBottom: 26 }}>
      <iframe
        className="qrs-video-frame"
        src={playerUrl || embed}
        title="YouTube 视频播放器"
        loading="lazy"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        style={{ marginBottom: 8 }}
      />
      <a
        className="qmrss-btn"
        href={watchUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => handleExternalClick(event, watchUrl, openExternalLink)}
      >
        <Icon name="external-link" size={16} />在 YouTube 打开
      </a>
    </div>
  );
}
