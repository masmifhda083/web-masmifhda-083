// src/utils/postFilter.ts

export function normalizeAuthorUsername(value?: string | null): string {
    if (!value) return '';
    const last = value.trim().split('/').pop() ?? '';
    return last.replace(/\.mdx?$/i, '').trim().toLowerCase().replace(/\s+/g, '-');
}

export function isPublicPost(post: any, now = new Date()): boolean {
    const status = post.data.status ?? 'published';
    const pubDate = post.data.pubdate ? new Date(post.data.pubdate) : null;
    const scheduledTime = post.data.scheduledTime ? new Date(post.data.scheduledTime) : null;
    if (pubDate && pubDate > now) return false;
    if (status === 'scheduled') return !!scheduledTime && scheduledTime <= now;
    return status === 'published';
}

// Single public pipeline: visibility filter, then newest first.
export function getVisiblePosts(posts: any[]) {
    const now = new Date();
    return posts
        .filter((post) => isPublicPost(post, now))
        .sort((a, b) => {
            const diff = new Date(b.data.pubdate ?? 0).getTime() - new Date(a.data.pubdate ?? 0).getTime();
            return diff || String(a.id).localeCompare(String(b.id));
        });
}
