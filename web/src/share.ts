type Sharing = { share?: Navigator['share']; clipboard?: Pick<Clipboard, 'writeText'> };

export async function shareScore(api: Sharing, score: number, won: boolean, page: string) {
  const url = new URL('./', page).href;
  const text = `I scored ${score} in Hyper Jump${won ? ' and defeated the Overmind' : ''}!`;
  if (api.share) {
    try {
      await api.share({ title: 'Hyper Jump', text, url });
      return '';
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return '';
    }
  }
  const message = `${text} ${url}`;
  if (!api.clipboard) return message;
  try {
    await api.clipboard.writeText(message);
    return 'Score and game link copied';
  } catch {
    return message;
  }
}
