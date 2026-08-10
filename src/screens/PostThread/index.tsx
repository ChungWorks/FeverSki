import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {useWindowDimensions, View} from 'react-native'
import Animated, {FadeIn, useAnimatedStyle} from 'react-native-reanimated'
import {
  type AppBskyActorDefs,
  type AppBskyFeedDefs,
  AppBskyFeedPost,
  moderatePost,
} from '@atproto/api'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {useInitialNumToRender} from '#/lib/hooks/useInitialNumToRender'
import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {usePostViewTracking} from '#/lib/hooks/usePostViewTracking'
import {cleanError} from '#/lib/strings/errors'
import {usePostViewAuthorShadowFilter} from '#/state/cache/profile-shadow'
import {useFeedFeedback} from '#/state/feed-feedback'
import {useAlsoLikedCollapseByDefault} from '#/state/preferences/also-liked-collapse-by-default'
import {useAlsoLikedFeedEnabled} from '#/state/preferences/also-liked-feed-enabled'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePostThreadEngagementTabs} from '#/state/preferences/post-thread-engagement-tabs'
import {
  ALSO_LIKED_PAGE_SIZE,
  usePostAlsoLikedQuery,
} from '#/state/queries/post-also-liked'
import {useLikedByQuery} from '#/state/queries/post-liked-by'
import {usePostQuotesQuery} from '#/state/queries/post-quotes'
import {usePostRepostedByQuery} from '#/state/queries/post-reposted-by'
import {type ThreadView} from '#/state/queries/preferences/useThreadPreferences'
import {
  PostThreadContextProvider,
  usePostThread,
} from '#/state/queries/usePostThread'
import {useSession} from '#/state/session'
import {type OnPostSuccessData} from '#/state/shell/composer'
import {useShellLayout} from '#/state/shell/shell-layout'
import {useUnstablePostSource} from '#/state/unstable-post-source'
import {
  PagerWithHeader,
  type PagerWithHeaderChildParams,
} from '#/view/com/pager/PagerWithHeader'
import {Post} from '#/view/com/post/Post'
import {ProfileCardWithFollowBtn} from '#/view/com/profile/ProfileCard'
import {List, type ListMethods} from '#/view/com/util/List'
import {
  PostLoadingPlaceholder,
  ProfileCardLoadingPlaceholder,
} from '#/view/com/util/LoadingPlaceholder'
import {HeaderDropdown} from '#/screens/PostThread/components/HeaderDropdown'
import {HeaderReaderToggle} from '#/screens/PostThread/components/HeaderReaderToggle'
import {
  type PostThreadTab,
  PostThreadTabIndicator,
  PostThreadTabs,
} from '#/screens/PostThread/components/PostThreadTabs'
import {ThreadAlsoLiked} from '#/screens/PostThread/components/ThreadAlsoLiked'
import {ThreadComposePrompt} from '#/screens/PostThread/components/ThreadComposePrompt'
import {ThreadError} from '#/screens/PostThread/components/ThreadError'
import {
  ThreadItemAnchor,
  ThreadItemAnchorSkeleton,
} from '#/screens/PostThread/components/ThreadItemAnchor'
import {ThreadItemAnchorNoUnauthenticated} from '#/screens/PostThread/components/ThreadItemAnchorNoUnauthenticated'
import {
  ThreadItemPost,
  ThreadItemPostSkeleton,
} from '#/screens/PostThread/components/ThreadItemPost'
import {ThreadItemPostNoUnauthenticated} from '#/screens/PostThread/components/ThreadItemPostNoUnauthenticated'
import {ThreadItemPostTombstone} from '#/screens/PostThread/components/ThreadItemPostTombstone'
import {ThreadItemReaderSegment} from '#/screens/PostThread/components/ThreadItemReaderSegment'
import {ThreadItemReadMore} from '#/screens/PostThread/components/ThreadItemReadMore'
import {ThreadItemReadMoreUp} from '#/screens/PostThread/components/ThreadItemReadMoreUp'
import {ThreadItemReplyComposerSkeleton} from '#/screens/PostThread/components/ThreadItemReplyComposer'
import {ThreadItemShowOtherReplies} from '#/screens/PostThread/components/ThreadItemShowOtherReplies'
import {
  ThreadItemTreePost,
  ThreadItemTreePostSkeleton,
} from '#/screens/PostThread/components/ThreadItemTreePost'
import {buildReaderThread, type ReaderItem} from '#/screens/PostThread/reader'
import {
  atoms as a,
  native,
  platform,
  tokens,
  useBreakpoints,
  useTheme,
  web,
} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {ChevronTop_Stroke2_Corner0_Rounded as ChevronTopIcon} from '#/components/icons/Chevron'
import * as Layout from '#/components/Layout'
import {ListFooter} from '#/components/Lists'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_IOS, IS_NATIVE} from '#/env'

const PARENT_CHUNK_SIZE = IS_NATIVE ? 5 : 20
const CHILDREN_CHUNK_SIZE = 50

type PostThreadListItem =
  | {type: 'thread'; key: string; item: ReaderItem}
  | {type: 'tabs'; key: string}
  | {
      type: 'profile'
      key: string
      profile: AppBskyActorDefs.ProfileView
      first: boolean
    }
  | {
      type: 'quote'
      key: string
      post: AppBskyFeedDefs.PostView
      first: boolean
    }
  | {
      type: 'also-liked'
      key: string
      post: AppBskyFeedDefs.PostView
      first: boolean
    }
  | {
      type: 'engagement-state'
      key: string
      state: 'loading' | 'empty' | 'error'
      message?: string
    }

export function PostThread({
  uri,
  initialView,
}: {
  uri: string
  initialView?: 'reader'
}) {
  const ax = useAnalytics()
  const t = useTheme()
  const {gtMobile} = useBreakpoints()
  const {hasSession} = useSession()
  const initialNumToRender = useInitialNumToRender()
  const {height: windowHeight} = useWindowDimensions()
  const moderationOpts = useModerationOpts()
  const anchorPostSource = useUnstablePostSource(uri)
  const feedFeedback = useFeedFeedback(
    anchorPostSource?.feedSourceInfo,
    hasSession,
  )

  /*
   * Reader view always reads the full thread from the start, so while it's
   * active the query is re-anchored at the thread root. When entering the
   * screen directly in reader view, the anchor data isn't available yet, so
   * the root starts as the anchor itself and the correction effect below
   * re-anchors once data arrives.
   */
  const [readerRoot, setReaderRoot] = useState<string | null>(null)

  /*
   * One query to rule them all
   */
  const thread = usePostThread({anchor: readerRoot ?? uri, initialView})
  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- restored memoization
  const {anchor, hasParents} = useMemo(() => {
    let hasParents = false
    for (const item of thread.data.items) {
      if (item.type === 'threadPost' && item.depth === 0) {
        return {anchor: item, hasParents}
      }
      hasParents = true
    }
    return {hasParents}
  }, [thread.data.items])

  // Track post:view event when anchor post is viewed
  const seenPostUriRef = useRef<string | null>(null)
  useEffect(() => {
    if (
      anchor?.type === 'threadPost' &&
      anchor.value.post.uri !== seenPostUriRef.current
    ) {
      const post = anchor.value.post
      seenPostUriRef.current = post.uri

      ax.metric('post:view', {
        uri: post.uri,
        authorDid: post.author.did,
        logContext: 'Post',
        feedDescriptor: feedFeedback.feedDescriptor,
      })
    }
  }, [ax, anchor, feedFeedback.feedDescriptor])

  // Track post:view events for parent posts and replies (non-anchor posts)
  const trackThreadItemView = usePostViewTracking('PostThreadItem')

  const {openComposer} = useOpenComposer()
  const optimisticOnPostReply = useNonReactiveCallback(
    (payload: OnPostSuccessData) => {
      if (payload) {
        const {replyToUri, posts} = payload
        if (replyToUri && posts.length) {
          thread.actions.insertReplies(replyToUri, posts)
        }
      }
    },
  )
  const onReplyToAnchor = useNonReactiveCallback(() => {
    if (anchor?.type !== 'threadPost') {
      return
    }
    const post = anchor.value.post
    openComposer({
      replyTo: {
        uri: anchor.uri,
        cid: post.cid,
        text: post.record.text,
        author: post.author,
        embed: post.embed,
        moderation: anchor.moderation,
        langs: post.record.langs,
      },
      onPostSuccess: optimisticOnPostReply,
      logContext: 'PostReply',
    })

    if (anchorPostSource) {
      feedFeedback.sendInteraction({
        item: post.uri,
        event: 'app.bsky.feed.defs#interactionReply',
        feedContext: anchorPostSource.post.feedContext,
        reqId: anchorPostSource.post.reqId,
      })
    }
  })

  const isRoot = !!anchor && anchor.value.post.record.reply === undefined
  const canReply = !anchor?.value.post?.viewer?.replyDisabled
  const alsoLikedFeedEnabled = useAlsoLikedFeedEnabled()
  const alsoLikedCollapseByDefault = useAlsoLikedCollapseByDefault()
  const engagementTabsEnabled = usePostThreadEngagementTabs()
  const [selectedTab, setSelectedTab] = useState<PostThreadTab>('replies')
  useEffect(() => {
    // A route push can reuse this screen instance.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedTab('replies')
  }, [uri])
  const engagementUri =
    anchor?.type === 'threadPost' ? anchor.value.post.uri : undefined
  const alsoLikedAnchorUri =
    anchor?.type === 'threadPost' && isRoot ? anchor.value.post.uri : undefined
  const showAlsoLikedTab = Boolean(alsoLikedAnchorUri && alsoLikedFeedEnabled)
  const engagementTabs = useMemo<PostThreadTab[]>(
    () => [
      'replies',
      'quotes',
      'reposts',
      'likes',
      ...(showAlsoLikedTab ? (['also-liked'] as const) : []),
    ],
    [showAlsoLikedTab],
  )
  const [deferParents, setDeferParents] = useState(true)
  const [alsoLikedCollapsed, setAlsoLikedCollapsed] = useState(
    alsoLikedCollapseByDefault,
  )
  const [maxAlsoLikedCount, setMaxAlsoLikedCount] =
    useState(ALSO_LIKED_PAGE_SIZE)
  useEffect(() => {
    setAlsoLikedCollapsed(alsoLikedCollapseByDefault)
  }, [alsoLikedAnchorUri, alsoLikedCollapseByDefault])
  useEffect(() => {
    setMaxAlsoLikedCount(ALSO_LIKED_PAGE_SIZE)
  }, [alsoLikedAnchorUri])
  useEffect(() => {
    if (alsoLikedCollapsed) {
      setMaxAlsoLikedCount(ALSO_LIKED_PAGE_SIZE)
    }
  }, [alsoLikedCollapsed])
  const alsoLikedVisible =
    Boolean(alsoLikedAnchorUri) &&
    alsoLikedFeedEnabled &&
    !thread.state.isPlaceholderData &&
    !deferParents
  const alsoLikedEnabled =
    (engagementTabsEnabled && showAlsoLikedTab) ||
    (!engagementTabsEnabled && alsoLikedVisible && !alsoLikedCollapsed)

  const repostedBy = usePostRepostedByQuery(
    engagementTabsEnabled ? engagementUri : undefined,
  )
  const likedBy = useLikedByQuery(
    engagementTabsEnabled ? engagementUri : undefined,
  )
  const quotes = usePostQuotesQuery(
    engagementTabsEnabled ? engagementUri : undefined,
  )
  const alsoLiked = usePostAlsoLikedQuery(alsoLikedAnchorUri, {
    enabled: alsoLikedEnabled,
  })

  const repostedByProfiles = useMemo(
    () => repostedBy.data?.pages.flatMap(page => page.repostedBy) ?? [],
    [repostedBy.data],
  )
  const likedByProfiles = useMemo(
    () => likedBy.data?.pages.flatMap(page => page.likes) ?? [],
    [likedBy.data],
  )
  const quotePosts = useMemo(() => {
    if (!moderationOpts) return []
    return (
      quotes.data?.pages
        .flatMap(page => page.posts)
        .filter(post => AppBskyFeedPost.isRecord(post.record)) ?? []
    )
  }, [quotes.data, moderationOpts])
  const alsoLikedPosts = useMemo(() => {
    const seen = new Set<string>()
    return (alsoLiked.data?.pages ?? [])
      .flatMap(page => page.posts)
      .filter(post => {
        if (seen.has(post.uri)) return false
        seen.add(post.uri)
        return true
      })
  }, [alsoLiked.data])
  const blockedOrMutedAlsoLikedAuthors =
    usePostViewAuthorShadowFilter(alsoLikedPosts)
  const filteredAlsoLikedPosts = useMemo(() => {
    return alsoLikedPosts.filter(post => {
      if (blockedOrMutedAlsoLikedAuthors.includes(post.author.did)) {
        return false
      }
      if (!moderationOpts) {
        return true
      }
      return !moderatePost(post, moderationOpts).ui('contentList').filter
    })
  }, [alsoLikedPosts, blockedOrMutedAlsoLikedAuthors, moderationOpts])
  const visibleAlsoLikedPosts = useMemo(() => {
    return filteredAlsoLikedPosts.slice(0, maxAlsoLikedCount)
  }, [filteredAlsoLikedPosts, maxAlsoLikedCount])
  const [maxParentCount, setMaxParentCount] = useState(PARENT_CHUNK_SIZE)
  const [maxChildrenCount, setMaxChildrenCount] = useState(CHILDREN_CHUNK_SIZE)
  const totalParentCount = useRef(0) // recomputed below
  const totalChildrenCount = useRef(thread.data.items.length) // recomputed below
  const listRef = useRef<ListMethods>(null)
  const anchorRef = useRef<View | null>(null)
  const headerRef = useRef<View | null>(null)
  const alsoLikedHeaderRef = useRef<View | null>(null)
  const contentSizeAnimationFrameRef = useRef<number | null>(null)

  /*
   * On a cold load, parents are not prepended until the anchor post has
   * rendered as the first item in the list. This gives us a consistent
   * reference point for which to pin the anchor post to the top of the screen.
   *
   * We simulate a cold load any time the user changes the view or sort params
   * so that this handling is consistent.
   *
   * On native, `maintainVisibleContentPosition={{minIndexForVisible: 0}}` gives
   * us this for free, since the anchor post is the first item in the list.
   *
   * On web, `onContentSizeChange` is used to get ahead of next paint and handle
   * this scrolling.
   */
  /**
   * Used to flag whether we should scroll to the anchor post. On a cold load,
   * this is always true. And when a user changes thread parameters, we also
   * manually set this to true.
   */
  const shouldHandleScroll = useRef(true)
  /**
   * Called any time the content size of the list changes. Could be a fresh
   * render, items being added to the list, or any resize that changes the
   * scrollable size of the content.
   *
   * We want this to fire every time we change params (which will reset
   * `deferParents` via `onLayout` on the anchor post, due to the key change),
   * or click into a new post (which will result in a fresh `deferParents`
   * hook).
   *
   * The result being: any intentional change in view by the user will result
   * in the anchor being pinned as the first item.
   */
  const onContentSizeChangeWebOnly = web(
    useNonReactiveCallback(() => {
      if (contentSizeAnimationFrameRef.current !== null) {
        cancelAnimationFrame(contentSizeAnimationFrameRef.current)
      }

      contentSizeAnimationFrameRef.current = requestAnimationFrame(() => {
        contentSizeAnimationFrameRef.current = null
        const list = listRef.current
        const anchorElement = anchorRef.current as unknown as Element | null
        const header = headerRef.current as unknown as Element | null

        if (list && anchorElement && header && shouldHandleScroll.current) {
          const anchorOffsetTop = anchorElement.getBoundingClientRect().top
          const headerHeight = header.getBoundingClientRect().height

          /*
           * `deferParents` is `true` on a cold load, and always reset to
           * `true` when params change via `prepareForParamsUpdate`.
           *
           * On a cold load or a push to a new post, on the first pass of this
           * logic, the anchor post is the first item in the list. Therefore
           * `anchorOffsetTop - headerHeight` will be 0.
           *
           * When a user changes thread params, on the first pass of this logic,
           * the anchor post may not move (if there are no parents above it), or it
           * may have gone off the screen above, because of the sudden lack of
           * parents due to `deferParents === true`. This negative value (minus
           * `headerHeight`) will result in a _negative_ `offset` value, which will
           * scroll the anchor post _down_ to the top of the screen.
           *
           * However, `prepareForParamsUpdate` also resets scroll to `0`, so when a user
           * changes params, the anchor post's offset will actually be equivalent
           * to the `headerHeight` because of how the DOM is stacked on web.
           * Therefore, `anchorOffsetTop - headerHeight` will once again be 0,
           * which means the first pass in this case will result in no scroll.
           *
           * Then, once parents are prepended, this will fire again. Now, the
           * `anchorOffsetTop` will be positive, which minus the header height,
           * will give us a _positive_ offset, which will scroll the anchor post
           * back _up_ to the top of the screen.
           */
          const offset = anchorOffsetTop - headerHeight
          list.scrollToOffset({offset})

          /*
           * After we manage to do a positive adjustment, we need to ensure this
           * doesn't run again until scroll handling is requested again via
           * `shouldHandleScroll.current === true` and a params change via
           * `prepareForParamsUpdate`.
           *
           * The `isRoot` here is needed because if we're looking at the anchor
           * post, this handler will not fire after `deferParents` is set to
           * `false`, since there are no parents to render above it. In this case,
           * we want to make sure `shouldHandleScroll` is set to `false` right away
           * so that subsequent size changes unrelated to a params change (like
           * pagination) do not affect scroll.
           */
          if (offset > 0 || isRoot) shouldHandleScroll.current = false
        }
      })
    }),
  )

  /**
   * Ditto the above, but for native.
   */
  const onContentSizeChangeNativeOnly = native(() => {
    const list = listRef.current
    const anchorElement = anchorRef.current

    if (list && anchorElement && shouldHandleScroll.current) {
      /*
       * `prepareForParamsUpdate` is called any time the user changes thread params like
       * `view` or `sort`, which sets `deferParents(true)` and resets the
       * scroll to the top of the list. However, there is a split second
       * where the top of the list is wherever the parents _just were_. So if
       * there were parents, the anchor is not at the top of the list just
       * prior to this handler being called.
       *
       * Once this handler is called, the anchor post is the first item in
       * the list (because of `deferParents` being `true`), and so we can
       * synchronously scroll the list back to the top of the list (which is
       * 0 on native, no need to handle `headerHeight`).
       */
      list.scrollToOffset({
        animated: false,
        offset: 0,
      })

      /*
       * After this first pass, `deferParents` will be `false`, and those
       * will render in. However, the anchor post will retain its position
       * because of `maintainVisibleContentPosition` handling on native. So we
       * don't need to let this handler run again, like we do on web.
       */
      shouldHandleScroll.current = false
    }
  })

  /**
   * Called any time the user changes thread params, such as `view` or `sort`.
   * Prepares the UI for repositioning of the scroll so that the anchor post is
   * always at the top after a params change.
   *
   * No need to handle max parents here, deferParents will handle that and we
   * want it to re-render with the same items above the anchor.
   */
  const prepareForParamsUpdate = useCallback(() => {
    /**
     * Truncate list so that anchor post is the first item in the list. Manual
     * scroll handling on web is predicated on this, and on native, this allows
     * `maintainVisibleContentPosition` to do its thing.
     */
    setDeferParents(true)
    // reset this to a lower value for faster re-render
    setMaxChildrenCount(CHILDREN_CHUNK_SIZE)
    // set flag
    shouldHandleScroll.current = true
  }, [setDeferParents, setMaxChildrenCount])

  const setSortWrapped = useCallback(
    (sort: string) => {
      setExpandedSeamUri(null)
      prepareForParamsUpdate()
      thread.actions.setSort(sort)
    },
    [thread, prepareForParamsUpdate],
  )

  /*
   * Reader view state. At most one seam is open at a time, tracked by its post
   * URI (null when none). Resets any time thread params change.
   */
  const [expandedSeamUri, setExpandedSeamUri] = useState<string | null>(null)
  const toggleSeam = useCallback(
    (seamUri: string) => {
      const willExpand = expandedSeamUri !== seamUri
      ax.metric('thread:click:readerSeamToggle', {expanded: willExpand})
      setExpandedSeamUri(willExpand ? seamUri : null)
    },
    [ax, expandedSeamUri],
  )
  /**
   * The view to restore when the header reader toggle is switched off. Null
   * until a non-reader view is seen this visit (e.g. when deep-linked
   * directly into reader view), in which case the user's saved preference is
   * used instead.
   */
  const lastNonReaderView = useRef<ThreadView | null>(null)

  const setViewWrapped = useCallback(
    (view: ThreadView) => {
      if (view === 'reader') {
        if (thread.state.view !== 'reader') {
          lastNonReaderView.current = thread.state.view
        }
        /*
         * Reader always reads from the start of the thread. If the anchor
         * data hasn't loaded yet, the effect below corrects the root once it
         * arrives.
         */
        setReaderRoot(
          anchor?.value.post.record.reply?.root?.uri ?? anchor?.uri ?? uri,
        )
      } else {
        setReaderRoot(null)
      }
      setExpandedSeamUri(null)
      prepareForParamsUpdate()
      thread.actions.setView(view)
    },
    [thread, anchor, uri, prepareForParamsUpdate],
  )

  /*
   * If reader view was entered before the thread data was available, the
   * root couldn't be derived at toggle time. Correct it once data arrives.
   */
  const readerRootCorrection =
    thread.state.view === 'reader' && anchor?.type === 'threadPost'
      ? (anchor.value.post.record.reply?.root?.uri ?? null)
      : null
  useEffect(() => {
    if (readerRootCorrection && readerRootCorrection !== readerRoot) {
      /*
       * One-shot correction after async data arrival (cold deep-link into a
       * mid-thread post). Re-anchoring requires the same scroll and
       * pagination reset as any other params change.
       */
      // eslint-disable-next-line react-hooks/set-state-in-effect
      prepareForParamsUpdate()
      setReaderRoot(readerRootCorrection)
    }
  }, [readerRootCorrection, readerRoot, prepareForParamsUpdate])

  const onPressReaderToggle = useCallback(() => {
    const enabled = thread.state.view !== 'reader'
    ax.metric('thread:click:readerToggle', {enabled, via: 'header'})
    setViewWrapped(
      enabled
        ? 'reader'
        : (lastNonReaderView.current ?? thread.state.savedView),
    )
  }, [ax, thread.state.view, thread.state.savedView, setViewWrapped])

  /**
   * Whether to surface the reader toggle. The anchor must itself be part of the
   * OP self-thread - the root, or an `opThread` post mid-chain - otherwise the
   * chain is just incidental context above a reply the user navigated into.
   */
  const hasOpThreadChain = useMemo(() => {
    if (anchor?.type !== 'threadPost') return false
    if (!(isRoot || anchor.value.opThread)) return false
    return thread.data.items.some(
      item =>
        item.type === 'threadPost' && item.depth !== 0 && item.value.opThread,
    )
  }, [thread.data.items, anchor, isRoot])

  /*
   * Keep this sticky while a sort change temporarily replaces the response
   * with anchor-only placeholder data. On iOS, maintaining a visible child
   * while the reader transform or a sort reorders that child's surrounding
   * native views can crash the list. Parent prepending still uses the normal
   * behavior for threads whose item identities remain stable.
   */
  const opThreadChainUri = useRef<string | null>(null)
  if (opThreadChainUri.current !== uri) {
    opThreadChainUri.current = hasOpThreadChain ? uri : null
  } else if (hasOpThreadChain) {
    opThreadChainUri.current = uri
  }
  const disableIosVisiblePositionMaintenance =
    IS_IOS &&
    (thread.state.view === 'reader' || opThreadChainUri.current === uri)

  const onStartReached = () => {
    if (thread.state.isFetching) return
    // can be true after `prepareForParamsUpdate` is called
    if (deferParents) return
    // prevent any state mutations if we know we're done
    if (maxParentCount >= totalParentCount.current) return
    setMaxParentCount(n => n + PARENT_CHUNK_SIZE)
  }

  const onEndReached = () => {
    if (engagementTabsEnabled && selectedTab === 'reposts') {
      if (repostedBy.hasNextPage && !repostedBy.isFetchingNextPage) {
        void repostedBy.fetchNextPage()
      }
      return
    }
    if (engagementTabsEnabled && selectedTab === 'likes') {
      if (likedBy.hasNextPage && !likedBy.isFetchingNextPage) {
        void likedBy.fetchNextPage()
      }
      return
    }
    if (engagementTabsEnabled && selectedTab === 'quotes') {
      if (quotes.hasNextPage && !quotes.isFetchingNextPage) {
        void quotes.fetchNextPage()
      }
      return
    }
    if (engagementTabsEnabled && selectedTab === 'also-liked') {
      if (alsoLiked.hasNextPage && !alsoLiked.isFetchingNextPage) {
        void alsoLiked.fetchNextPage()
      }
      return
    }

    if (thread.state.isFetching || deferParents) return
    if (maxChildrenCount < totalChildrenCount.current) {
      setMaxChildrenCount(prev => prev + CHILDREN_CHUNK_SIZE)
      return
    }
    if (!engagementTabsEnabled && alsoLikedEnabled) {
      if (visibleAlsoLikedPosts.length < filteredAlsoLikedPosts.length) {
        setMaxAlsoLikedCount(current =>
          Math.min(
            current + ALSO_LIKED_PAGE_SIZE,
            filteredAlsoLikedPosts.length,
          ),
        )
        return
      }
      if (alsoLiked.hasNextPage && !alsoLiked.isFetchingNextPage) {
        void alsoLiked.fetchNextPage()
      }
    }
  }

  /*
   * In reader view, the OP self-thread chain is collapsed into continuous
   * segments separated by expandable seams before pagination slicing.
   */
  const reader = useMemo(() => {
    return thread.state.view === 'reader'
      ? buildReaderThread(thread.data.items, {expandedSeamUri})
      : null
  }, [thread.state.view, thread.data.items, expandedSeamUri])
  const sourceItems = reader?.items ?? thread.data.items

  /*
   * Show a floating collapse button when the open seam has replies, so the
   * user can close them without scrolling back up.
   */
  const showHideRepliesButton =
    !!expandedSeamUri && (reader?.expandedSeam?.hiddenReplyCount ?? 0) > 0

  const slices = useMemo(() => {
    const results: ReaderItem[] = []

    if (!sourceItems.length) return results

    /*
     * Pagination hack, tracks the # of items below the anchor post.
     */
    let childrenCount = 0

    for (let i = 0; i < sourceItems.length; i++) {
      const item = sourceItems[i]
      /*
       * Need to check `depth`, since not found or blocked posts are not
       * `threadPost`s, but still have `depth`.
       */
      const hasDepth = 'depth' in item

      /*
       * Handle anchor post.
       */
      if (hasDepth && item.depth === 0) {
        results.push(item)

        // Recalculate total parents current index.
        totalParentCount.current = i
        // Recalculate total children using (length - 1) - current index.
        totalChildrenCount.current = sourceItems.length - 1 - i

        /*
         * Walk up the parents, limiting by `maxParentCount`
         */
        if (!deferParents) {
          const start = i - 1
          if (start >= 0) {
            const limit = Math.max(0, start - maxParentCount)
            for (let pi = start; pi >= limit; pi--) {
              results.unshift(sourceItems[pi])
            }
          }
        }
      } else {
        // ignore any parent items
        if (item.type === 'readMoreUp' || (hasDepth && item.depth < 0)) continue
        // can exit early if we've reached the max children count
        if (childrenCount > maxChildrenCount) break

        results.push(item)
        childrenCount++
      }
    }

    return results
  }, [sourceItems, deferParents, maxParentCount, maxChildrenCount])

  /**
   * Defer rendering reply skeletons so that the anchor post (from cache)
   * can paint without being blocked by skeleton layout work. On mount,
   * skeletons are filtered out. After the first render, they're added
   * back via a low-priority transition.
   */
  const [showReplySkeletons, setShowReplySkeletons] = useState(false)
  useEffect(() => {
    if (thread.state.isPlaceholderData && !showReplySkeletons) {
      startTransition(() => {
        setShowReplySkeletons(true)
      })
    }
  }, [thread.state.isPlaceholderData, showReplySkeletons])

  const deferredSlices = useMemo(() => {
    if (showReplySkeletons) return slices
    return slices.filter(
      item => !(item.type === 'skeleton' && item.item === 'reply'),
    )
  }, [slices, showReplySkeletons])

  const isTombstoneView = useMemo(() => {
    if (deferredSlices.length > 1) return false
    return deferredSlices.every(
      item =>
        item.type === 'threadPostBlocked' || item.type === 'threadPostNotFound',
    )
  }, [deferredSlices])

  const engagementRowsByTab = useMemo(() => {
    const rows: Record<PostThreadTab, PostThreadListItem[]> = {
      replies: [],
      quotes: [],
      reposts: [],
      likes: [],
      'also-liked': [],
    }
    if (repostedByProfiles.length > 0) {
      rows.reposts = repostedByProfiles.map((profile, index) => ({
        type: 'profile',
        key: `repost-${profile.did}`,
        profile,
        first: index === 0,
      }))
    } else {
      rows.reposts = [
        engagementState('reposts', repostedBy.isLoading, repostedBy.error),
      ]
    }
    if (likedByProfiles.length > 0) {
      rows.likes = likedByProfiles.map((like, index) => ({
        type: 'profile',
        key: `like-${like.actor.did}`,
        profile: like.actor,
        first: index === 0,
      }))
    } else {
      rows.likes = [engagementState('likes', likedBy.isLoading, likedBy.error)]
    }
    if (quotePosts.length > 0) {
      rows.quotes = quotePosts.map((post, index) => ({
        type: 'quote',
        key: `quote-${post.uri}`,
        post,
        first: index === 0,
      }))
    } else {
      rows.quotes = [engagementState('quotes', quotes.isLoading, quotes.error)]
    }
    if (filteredAlsoLikedPosts.length > 0) {
      rows['also-liked'] = filteredAlsoLikedPosts.map((post, index) => ({
        type: 'also-liked',
        key: `also-liked-${post.uri}`,
        post,
        first: index === 0,
      }))
    } else {
      rows['also-liked'] = [
        engagementState('also-liked', alsoLiked.isLoading, alsoLiked.error),
      ]
    }
    return rows
  }, [
    repostedByProfiles,
    repostedBy.isLoading,
    repostedBy.error,
    likedByProfiles,
    likedBy.isLoading,
    likedBy.error,
    quotePosts,
    quotes.isLoading,
    quotes.error,
    filteredAlsoLikedPosts,
    alsoLiked.isLoading,
    alsoLiked.error,
  ])

  const engagementRows = engagementRowsByTab[selectedTab]
  const threadAnchorIndex = deferredSlices.findIndex(
    item => 'depth' in item && item.depth === 0,
  )

  const listItems = useMemo<PostThreadListItem[]>(() => {
    if (!engagementTabsEnabled) {
      return deferredSlices.map(item => ({type: 'thread', key: item.key, item}))
    }
    const visibleThreadItems =
      selectedTab === 'replies' || threadAnchorIndex < 0
        ? deferredSlices
        : deferredSlices.slice(0, threadAnchorIndex + 1)
    const result: PostThreadListItem[] = []

    for (const item of visibleThreadItems) {
      result.push({type: 'thread', key: item.key, item})
      if (
        'depth' in item &&
        item.depth === 0 &&
        thread.state.view !== 'reader'
      ) {
        result.push({type: 'tabs', key: `tabs-${engagementUri ?? uri}`})
        if (selectedTab !== 'replies') {
          result.push(...engagementRows)
        }
      }
    }
    return result
  }, [
    deferredSlices,
    engagementRows,
    engagementTabsEnabled,
    engagementUri,
    selectedTab,
    threadAnchorIndex,
    thread.state.view,
    uri,
  ])

  const stickyTabIndex = listItems.findIndex(item => item.type === 'tabs')
  const pagerHeaderItems =
    threadAnchorIndex < 0
      ? deferredSlices
      : deferredSlices.slice(0, threadAnchorIndex + 1)
  const pagerPageItemsByTab = useMemo(() => {
    const replies =
      threadAnchorIndex < 0
        ? []
        : deferredSlices
            .slice(threadAnchorIndex + 1)
            .map(item => ({type: 'thread', key: item.key, item}) as const)
    return {
      replies,
      quotes: engagementRowsByTab.quotes,
      reposts: engagementRowsByTab.reposts,
      likes: engagementRowsByTab.likes,
      'also-liked': engagementRowsByTab['also-liked'],
    } satisfies Record<PostThreadTab, PostThreadListItem[]>
  }, [deferredSlices, engagementRowsByTab, threadAnchorIndex])

  const renderThreadItem = useCallback(
    ({item, index}: {item: ReaderItem; index: number}) => {
      if (item.type === 'threadPost') {
        if (item.depth < 0) {
          return (
            <ThreadItemPost
              item={item}
              threadgateRecord={thread.data.threadgate?.record ?? undefined}
              overrides={{
                topBorder: index === 0,
              }}
              onPostSuccess={optimisticOnPostReply}
            />
          )
        } else if (item.depth === 0) {
          return (
            /*
             * Keep this view wrapped so that the anchor post is always index 0
             * in the list and `maintainVisibleContentPosition` can do its
             * thing.
             */
            <View
              collapsable={false}
              style={
                engagementTabsEnabled && thread.state.view !== 'reader'
                  ? [a.border_b, t.atoms.border_contrast_low]
                  : undefined
              }>
              <View
                /*
                 * IMPORTANT: this is a load-bearing key on all platforms. We
                 * want to force `onLayout` to fire any time the thread params
                 * change so that `deferParents` is always reset to `false` once
                 * the anchor post is rendered.
                 *
                 * If we ever add additional thread params to this screen, they
                 * will need to be added here.
                 */
                key={item.uri + thread.state.view + thread.state.sort}
                ref={anchorRef}
                onLayout={() => setDeferParents(false)}
              />
              <ThreadItemAnchor
                item={item}
                readerSeam={
                  reader?.anchorSeam
                    ? {
                        ...reader.anchorSeam,
                        onToggle: () => toggleSeam(item.uri),
                        sort: thread.state.sort,
                      }
                    : undefined
                }
                threadgateRecord={thread.data.threadgate?.record ?? undefined}
                onPostSuccess={optimisticOnPostReply}
                postSource={anchorPostSource}
                hideExpandedMetrics={engagementTabsEnabled}
              />
            </View>
          )
        } else {
          if (thread.state.view === 'tree') {
            return (
              <ThreadItemTreePost
                item={item}
                threadgateRecord={thread.data.threadgate?.record ?? undefined}
                overrides={{
                  moderation: thread.state.otherItemsVisible && item.depth > 0,
                }}
                onPostSuccess={optimisticOnPostReply}
              />
            )
          } else {
            return (
              <ThreadItemPost
                item={item}
                threadgateRecord={thread.data.threadgate?.record ?? undefined}
                overrides={{
                  moderation: thread.state.otherItemsVisible && item.depth > 0,
                }}
                onPostSuccess={optimisticOnPostReply}
              />
            )
          }
        }
      } else if (item.type === 'readerSegment') {
        return (
          <ThreadItemReaderSegment
            item={item}
            sort={thread.state.sort}
            onToggleSeam={toggleSeam}
            threadgateRecord={thread.data.threadgate?.record ?? undefined}
            onPostSuccess={optimisticOnPostReply}
          />
        )
      } else if (item.type === 'threadPostNoUnauthenticated') {
        if (item.depth < 0) {
          return <ThreadItemPostNoUnauthenticated item={item} />
        } else if (item.depth === 0) {
          return <ThreadItemAnchorNoUnauthenticated />
        }
      } else if (item.type === 'readMore') {
        return (
          <ThreadItemReadMore
            item={item}
            view={thread.state.view === 'tree' ? 'tree' : 'linear'}
          />
        )
      } else if (item.type === 'readMoreUp') {
        return <ThreadItemReadMoreUp item={item} />
      } else if (item.type === 'threadPostBlocked') {
        return <ThreadItemPostTombstone type="blocked" />
      } else if (item.type === 'threadPostNotFound') {
        return <ThreadItemPostTombstone type="not-found" />
      } else if (item.type === 'replyComposer') {
        return (
          <View>
            {gtMobile && !engagementTabsEnabled && (
              <ThreadComposePrompt onPressCompose={onReplyToAnchor} />
            )}
          </View>
        )
      } else if (item.type === 'showOtherReplies') {
        return <ThreadItemShowOtherReplies onPress={item.onPress} />
      } else if (item.type === 'skeleton') {
        if (item.item === 'anchor') {
          return <ThreadItemAnchorSkeleton />
        } else if (item.item === 'reply') {
          if (thread.state.view === 'linear') {
            return <ThreadItemPostSkeleton index={index} />
          } else {
            return <ThreadItemTreePostSkeleton index={index} />
          }
        } else if (item.item === 'replyComposer') {
          return <ThreadItemReplyComposerSkeleton />
        }
      }
      return null
    },
    [
      thread,
      reader,
      toggleSeam,
      optimisticOnPostReply,
      onReplyToAnchor,
      gtMobile,
      anchorPostSource,
      engagementTabsEnabled,
      t.atoms.border_contrast_low,
    ],
  )

  const onSelectTab = useCallback(
    (tab: PostThreadTab) => {
      if (tab === selectedTab || (tab === 'also-liked' && !showAlsoLikedTab)) {
        return
      }
      if (tab !== 'replies' && thread.state.view === 'reader') {
        setViewWrapped(lastNonReaderView.current ?? thread.state.savedView)
      }
      setSelectedTab(tab)
    },
    [
      selectedTab,
      showAlsoLikedTab,
      thread.state.view,
      thread.state.savedView,
      setViewWrapped,
    ],
  )

  const renderItemForTab = useCallback(
    (
      tab: PostThreadTab,
      {item, index}: {item: PostThreadListItem; index: number},
    ) => {
      if (item.type === 'thread') {
        return renderThreadItem({item: item.item, index})
      }
      if (item.type === 'tabs') {
        return (
          <PostThreadTabs
            selected={tab}
            onSelect={onSelectTab}
            showAlsoLiked={showAlsoLikedTab}
          />
        )
      }
      if (item.type === 'profile') {
        return (
          <ProfileCardWithFollowBtn
            profile={item.profile}
            noBorder={item.first}
          />
        )
      }
      if (item.type === 'quote') {
        return (
          <Post
            post={item.post}
            hideTopBorder={item.first}
            hideQuoteEmbedUri={engagementUri}
          />
        )
      }
      if (item.type === 'also-liked') {
        return <Post post={item.post} hideTopBorder={item.first} />
      }
      return (
        <EngagementStateRow
          state={item.state}
          message={item.message}
          profiles={tab === 'reposts' || tab === 'likes'}
          onRetry={() => {
            if (tab === 'reposts') void repostedBy.refetch()
            if (tab === 'likes') void likedBy.refetch()
            if (tab === 'quotes') void quotes.refetch()
            if (tab === 'also-liked') void alsoLiked.refetch()
          }}
        />
      )
    },
    [
      renderThreadItem,
      onSelectTab,
      showAlsoLikedTab,
      engagementUri,
      repostedBy,
      likedBy,
      quotes,
      alsoLiked,
    ],
  )

  const defaultListFooterHeight = hasParents ? windowHeight - 200 : undefined
  const threadFooterSpacerHeight =
    platform({
      web: defaultListFooterHeight,
      default: deferParents ? windowHeight * 2 : defaultListFooterHeight,
    }) ?? 180
  const retryAlsoLiked = useCallback(() => {
    if (alsoLikedPosts.length > 0) {
      void alsoLiked.fetchNextPage()
      return
    }
    void alsoLiked.refetch()
  }, [alsoLiked, alsoLikedPosts.length])
  const toggleAlsoLikedCollapsed = useCallback(() => {
    setAlsoLikedCollapsed(current => !current)
  }, [])
  const getFooterState = (tab: PostThreadTab) => {
    if (tab === 'reposts') {
      return {
        isFetching: repostedBy.isFetchingNextPage,
        hasNextPage: Boolean(repostedBy.hasNextPage),
        error: repostedByProfiles.length
          ? cleanError(repostedBy.error)
          : undefined,
        retry: repostedBy.fetchNextPage,
      }
    }
    if (tab === 'likes') {
      return {
        isFetching: likedBy.isFetchingNextPage,
        hasNextPage: Boolean(likedBy.hasNextPage),
        error: likedByProfiles.length ? cleanError(likedBy.error) : undefined,
        retry: likedBy.fetchNextPage,
      }
    }
    if (tab === 'quotes') {
      return {
        isFetching: quotes.isFetchingNextPage,
        hasNextPage: Boolean(quotes.hasNextPage),
        error: quotePosts.length ? cleanError(quotes.error) : undefined,
        retry: quotes.fetchNextPage,
      }
    }
    if (tab === 'also-liked') {
      return {
        isFetching: alsoLiked.isFetchingNextPage,
        hasNextPage: Boolean(alsoLiked.hasNextPage),
        error: filteredAlsoLikedPosts.length
          ? cleanError(alsoLiked.error)
          : undefined,
        retry: alsoLiked.fetchNextPage,
      }
    }
    return {
      isFetching: false,
      hasNextPage: false,
      error: undefined,
      retry: undefined,
    }
  }
  const renderTabFooter = (tab: PostThreadTab) => {
    if (tab === 'replies') {
      return <View style={[a.w_full, {height: threadFooterSpacerHeight}]} />
    }
    const footer = getFooterState(tab)
    return (
      <View>
        {(footer.isFetching || footer.hasNextPage || footer.error) && (
          <ListFooter
            isFetchingNextPage={footer.isFetching}
            hasNextPage={footer.hasNextPage}
            error={footer.error}
            onRetry={footer.retry}
          />
        )}
        <View style={{height: threadFooterSpacerHeight}} />
      </View>
    )
  }

  useEffect(() => {
    return () => {
      if (contentSizeAnimationFrameRef.current !== null) {
        cancelAnimationFrame(contentSizeAnimationFrameRef.current)
      }
    }
  }, [])

  return (
    <PostThreadContextProvider context={thread.context}>
      <Layout.Header.Outer headerRef={headerRef}>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans context="description">Post</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        {(!engagementTabsEnabled || selectedTab === 'replies') &&
          (hasOpThreadChain || thread.state.view === 'reader') && (
            <Layout.Header.Slot>
              <HeaderReaderToggle
                active={thread.state.view === 'reader'}
                onPress={onPressReaderToggle}
              />
            </Layout.Header.Slot>
          )}
        {!engagementTabsEnabled || selectedTab === 'replies' ? (
          <Layout.Header.Slot>
            <HeaderDropdown
              sort={thread.state.sort}
              setSort={setSortWrapped}
              view={thread.state.view}
              setView={setViewWrapped}
              showReader={hasOpThreadChain || thread.state.view === 'reader'}
            />
          </Layout.Header.Slot>
        ) : selectedTab === 'also-liked' ? (
          <PostThreadTabIndicator tab={selectedTab} />
        ) : null}
      </Layout.Header.Outer>

      {thread.state.error ? (
        <ThreadError
          error={thread.state.error}
          onRetry={() => {
            void thread.actions.refetch()
          }}
        />
      ) : IS_NATIVE &&
        engagementTabsEnabled &&
        thread.state.view !== 'reader' ? (
        <PagerWithHeader
          items={engagementTabs}
          isHeaderReady={threadAnchorIndex >= 0}
          initialPage={engagementTabs.indexOf(selectedTab)}
          forwardHeaderVerticalGestures
          onPageSelected={index => {
            const tab = engagementTabs[index]
            if (tab) setSelectedTab(tab)
          }}
          renderHeader={() => (
            <View>
              {pagerHeaderItems.map((item, index) => (
                <View key={item.key}>{renderThreadItem({item, index})}</View>
              ))}
            </View>
          )}
          renderTabBar={props => {
            const tab = engagementTabs[props.selectedPage] ?? 'replies'
            return (
              <PostThreadTabs
                selected={tab}
                showAlsoLiked={showAlsoLikedTab}
                dragProgress={props.dragProgress}
                onSelect={nextTab => {
                  const index = engagementTabs.indexOf(nextTab)
                  if (index >= 0) props.onSelect?.(index)
                }}
              />
            )
          }}>
          {engagementTabs.map(
            tab =>
              ({
                headerHeight,
                scrollElRef,
                isFocused,
              }: PagerWithHeaderChildParams) => (
                <List
                  ref={
                    scrollElRef as React.MutableRefObject<ListMethods | null>
                  }
                  data={pagerPageItemsByTab[tab]}
                  renderItem={args => renderItemForTab(tab, args)}
                  keyExtractor={keyExtractor}
                  contentContainerStyle={{paddingTop: headerHeight}}
                  onContentSizeChange={
                    isFocused ? onContentSizeChangeNativeOnly : undefined
                  }
                  onStartReached={isFocused ? onStartReached : undefined}
                  onEndReached={isFocused ? onEndReached : undefined}
                  onEndReachedThreshold={2}
                  onStartReachedThreshold={1}
                  onItemSeen={(item: PostThreadListItem) => {
                    if (item.type === 'thread') {
                      if (
                        item.item.type === 'threadPost' &&
                        item.item.depth !== 0
                      ) {
                        trackThreadItemView(item.item.value.post)
                      } else if (item.item.type === 'readerSegment') {
                        trackThreadItemView(item.item.item.value.post)
                      }
                    } else if (
                      item.type === 'quote' ||
                      item.type === 'also-liked'
                    ) {
                      trackThreadItemView(item.post)
                    }
                  }}
                  maintainVisibleContentPosition={
                    tab === 'replies' && !disableIosVisiblePositionMaintenance
                      ? {minIndexForVisible: 0}
                      : undefined
                  }
                  desktopFixedHeight
                  sideBorders={false}
                  ListFooterComponent={renderTabFooter(tab)}
                  initialNumToRender={initialNumToRender}
                  windowSize={thread.state.isPlaceholderData ? 1 : 7}
                  maxToRenderPerBatch={5}
                  updateCellsBatchingPeriod={100}
                />
              ),
          )}
        </PagerWithHeader>
      ) : (
        <List
          ref={listRef}
          data={listItems}
          renderItem={args => renderItemForTab(selectedTab, args)}
          keyExtractor={keyExtractor}
          stickyHeaderIndices={
            stickyTabIndex >= 0 ? [stickyTabIndex] : undefined
          }
          stickyHeaderOffset={web(52)}
          onContentSizeChange={platform({
            web: onContentSizeChangeWebOnly,
            default: onContentSizeChangeNativeOnly,
          })}
          onStartReached={onStartReached}
          onEndReached={onEndReached}
          onEndReachedThreshold={2}
          onStartReachedThreshold={1}
          onItemSeen={(item: PostThreadListItem) => {
            // Track post:view for parent posts and replies (non-anchor posts)
            if (item.type === 'thread') {
              if (item.item.type === 'threadPost' && item.item.depth !== 0) {
                trackThreadItemView(item.item.value.post)
              } else if (item.item.type === 'readerSegment') {
                trackThreadItemView(item.item.item.value.post)
              }
            } else if (item.type === 'quote' || item.type === 'also-liked') {
              trackThreadItemView(item.post)
            }
          }}
          /**
           * NATIVE ONLY
           * {@link https://reactnative.dev/docs/scrollview#maintainvisiblecontentposition}
           */
          maintainVisibleContentPosition={
            (engagementTabsEnabled && selectedTab !== 'replies') ||
            disableIosVisiblePositionMaintenance
              ? undefined
              : {minIndexForVisible: 0}
          }
          desktopFixedHeight
          sideBorders={false}
          ListFooterComponent={
            !engagementTabsEnabled ? (
              <ThreadAlsoLiked
                posts={visibleAlsoLikedPosts}
                visible={alsoLikedVisible}
                collapsed={alsoLikedCollapsed}
                isLoading={alsoLiked.isLoading}
                showLoadingState={
                  !alsoLikedCollapsed &&
                  !alsoLiked.error &&
                  visibleAlsoLikedPosts.length === 0 &&
                  (!alsoLiked.isFetched ||
                    alsoLiked.isLoading ||
                    (alsoLiked.hasNextPage && alsoLiked.isFetchingNextPage))
                }
                isFetchingNextPage={alsoLiked.isFetchingNextPage}
                error={alsoLiked.error}
                onRetry={retryAlsoLiked}
                headerRef={alsoLikedHeaderRef}
                onToggleCollapsed={toggleAlsoLikedCollapsed}
                spacerHeight={
                  platform({
                    web: defaultListFooterHeight,
                    default: deferParents
                      ? windowHeight * 2
                      : defaultListFooterHeight,
                  }) ?? 180
                }
                isTombstoneView={isTombstoneView}
              />
            ) : selectedTab === 'replies' ? (
              renderTabFooter(selectedTab)
            ) : (
              renderTabFooter(selectedTab)
            )
          }
          initialNumToRender={initialNumToRender}
          /**
           * Default: 21
           *
           * Smaller for placeholder data so we don't waste time rendering skeletons
           */
          windowSize={thread.state.isPlaceholderData ? 1 : 7}
          /**
           * Default: 10
           */
          maxToRenderPerBatch={5}
          /**
           * Default: 50
           */
          updateCellsBatchingPeriod={100}
        />
      )}

      {!gtMobile &&
        !engagementTabsEnabled &&
        canReply &&
        hasSession &&
        thread.state.view !== 'reader' && (
          <MobileComposePrompt onPressReply={onReplyToAnchor} />
        )}

      {(!engagementTabsEnabled || selectedTab === 'replies') &&
        showHideRepliesButton && (
          <ReaderHideRepliesButton
            onPress={() => toggleSeam(expandedSeamUri)}
          />
        )}
    </PostThreadContextProvider>
  )
}

function engagementState(
  key: string,
  isLoading: boolean,
  error: unknown,
): PostThreadListItem {
  return {
    type: 'engagement-state',
    key: `engagement-state-${key}`,
    state: isLoading ? 'loading' : error ? 'error' : 'empty',
    message: error ? cleanError(error) : undefined,
  }
}

function EngagementStateRow({
  state,
  message,
  profiles,
  onRetry,
}: {
  state: 'loading' | 'empty' | 'error'
  message?: string
  profiles: boolean
  onRetry: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  if (state === 'loading') {
    return profiles ? (
      <View>
        <ProfileCardLoadingPlaceholder />
        <ProfileCardLoadingPlaceholder />
        <ProfileCardLoadingPlaceholder />
      </View>
    ) : (
      <View>
        <PostLoadingPlaceholder />
        <PostLoadingPlaceholder />
      </View>
    )
  }

  if (state === 'empty') return null

  return (
    <View
      style={[
        a.align_center,
        a.justify_center,
        a.gap_lg,
        a.px_lg,
        {minHeight: 220},
      ]}>
      <Text style={[a.text_md, a.text_center, t.atoms.text_contrast_medium]}>
        {message}
      </Text>
      {state === 'error' && (
        <Button
          label={l`Retry`}
          onPress={onRetry}
          color="secondary"
          size="small">
          <ButtonText>
            <Trans>Retry</Trans>
          </ButtonText>
        </Button>
      )}
    </View>
  )
}

/**
 * Floating pill shown while a reader seam is expanded to show replies, so
 * they can be collapsed from anywhere without scrolling back to the seam.
 */
function ReaderHideRepliesButton({onPress}: {onPress: () => void}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const {footerHeight} = useShellLayout()
  const enableSquareButtons = useEnableSquareButtons()

  const animatedStyle = useAnimatedStyle(() => {
    return {
      bottom: footerHeight.get() + tokens.space.lg,
    }
  })

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      pointerEvents="box-none"
      style={[a.fixed, a.left_0, a.right_0, a.align_center, animatedStyle]}>
      <Button label={l`Hide replies`} onPress={onPress} hitSlop={HITSLOP_10}>
        {({hovered, pressed}) => (
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_xs,
              a.px_lg,
              a.py_sm,
              enableSquareButtons ? a.rounded_sm : a.rounded_full,
              a.border,
              t.atoms.shadow_sm,
              t.atoms.border_contrast_low,
              hovered || pressed ? t.atoms.bg_contrast_25 : t.atoms.bg,
            ]}>
            <ChevronTopIcon
              size="sm"
              style={[t.atoms.text_contrast_medium]}
              aria-hidden
            />
            <Text style={[a.text_sm, a.font_semi_bold]}>
              <Trans>Hide replies</Trans>
            </Text>
          </View>
        )}
      </Button>
    </Animated.View>
  )
}

function MobileComposePrompt({onPressReply}: {onPressReply: () => unknown}) {
  const {footerHeight} = useShellLayout()

  const animatedStyle = useAnimatedStyle(() => {
    return {
      bottom: footerHeight.get(),
    }
  })

  return (
    <Animated.View style={[a.fixed, a.left_0, a.right_0, animatedStyle]}>
      <ThreadComposePrompt onPressCompose={onPressReply} />
    </Animated.View>
  )
}

const keyExtractor = (item: PostThreadListItem) => {
  return item.key
}
