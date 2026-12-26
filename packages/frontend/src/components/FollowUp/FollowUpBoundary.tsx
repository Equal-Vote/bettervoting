import { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';

declare global {
    interface Window {
        // Both set in index.html
        isFollowUpUrl: (url: string) => boolean;
        loadedOnFollowUp: boolean;
    }
}

/**
 * index.html leaves Matomo out of follow-up pages, but it only runs when a page is loaded. Moving to or from a
 * follow-up page without that (a router link, or Back) loads the page again, so that Matomo is never there on a
 * follow-up page and always there on the others.
 */
export default function FollowUpBoundary({ children }: { children: ReactNode }) {
    useLocation(); // Checks again each time the address changes
    const needsReload = window.isFollowUpUrl(window.location.href) !== window.loadedOnFollowUp;

    useEffect(() => {
        if (needsReload) window.location.reload();
    }, [needsReload]);

    return needsReload ? null : children;
}
