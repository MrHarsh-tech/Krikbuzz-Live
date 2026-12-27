interface Props {
  status: 'connecting' | 'live' | 'reconnecting' | 'offline';
}

const statusConfig = {
  connecting: { label: 'Connecting...', className: 'connecting' },
  live: { label: 'Live', className: 'live' },
  reconnecting: { label: 'Reconnecting...', className: 'reconnecting' },
  offline: { label: 'Offline', className: 'offline' },
};

export function ConnectionBanner({ status }: Props) {
  const config = statusConfig[status];

  if (status === 'live') return null;

  return (
    <div className={`connection-banner ${config.className}`} role="status" aria-live="polite">
      <span className="status-indicator" aria-hidden="true" />
      <span>{config.label}</span>
    </div>
  );
}