import {useCallback, useEffect, useRef} from 'react'
import {type LayoutChangeEvent, type ScrollView, View} from 'react-native'
import Animated, {
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated'
import {scheduleOnUI} from 'react-native-worklets'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {DraggableScrollView} from '#/view/com/pager/DraggableScrollView'
import {atoms as a, useTheme, web} from '#/alf'
import {Button} from '#/components/Button'
import {
  Heart2_Stroke2_Corner0_Rounded as HeartIcon,
  LikeRepost_Stroke2_Corner2_Rounded as AlsoLikedIcon,
} from '#/components/icons/Heart2'
import {CloseQuote_Stroke2_Corner1_Rounded as QuoteIcon} from '#/components/icons/Quote'
import {Reply as ReplyIcon} from '#/components/icons/Reply'
import {Repost_Stroke2_Corner3_Rounded as RepostIcon} from '#/components/icons/Repost'
import {Text} from '#/components/Typography'

export type PostThreadTab =
  | 'replies'
  | 'reposts'
  | 'quotes'
  | 'likes'
  | 'also-liked'

const TAB_ICONS = {
  replies: ReplyIcon,
  reposts: RepostIcon,
  quotes: QuoteIcon,
  likes: HeartIcon,
  'also-liked': AlsoLikedIcon,
} as const

export function PostThreadTabs({
  selected,
  onSelect,
  showAlsoLiked,
  dragProgress: suppliedDragProgress,
}: {
  selected: PostThreadTab
  onSelect: (tab: PostThreadTab) => void
  showAlsoLiked: boolean
  dragProgress?: SharedValue<number>
}) {
  const {_} = useLingui()
  const t = useTheme()
  const tabs: Array<{key: PostThreadTab; label: string; iconOnly?: boolean}> = [
    {key: 'replies', label: _(msg`Replies`)},
    {key: 'quotes', label: _(msg`Quotes`)},
    {key: 'reposts', label: _(msg`Reposts`)},
    {key: 'likes', label: _(msg`Likes`)},
  ]
  if (showAlsoLiked) {
    tabs.push({key: 'also-liked', label: _(msg`Also liked`), iconOnly: true})
  }
  const selectedIndex = tabs.findIndex(tab => tab.key === selected)
  const localDragProgress = useSharedValue(selectedIndex)
  const dragProgress = suppliedDragProgress ?? localDragProgress
  const scrollRef = useRef<ScrollView>(null)
  const contentSize = useSharedValue(0)
  const containerSize = useSharedValue(0)
  const tabLayouts = useSharedValue<{x: number; width: number}[]>([])
  const contentLayouts = useSharedValue<{width: number}[]>([])

  useEffect(() => {
    if (!suppliedDragProgress) {
      localDragProgress.set(selectedIndex)
    }
    const layout = tabLayouts.get()[selectedIndex]
    if (layout) {
      scrollRef.current?.scrollTo({
        x: Math.max(0, layout.x + layout.width / 2 - containerSize.get() / 2),
        animated: true,
      })
    }
  }, [
    containerSize,
    localDragProgress,
    suppliedDragProgress,
    selectedIndex,
    tabLayouts,
  ])

  const onTabLayout = useCallback(
    (index: number, layout: {x: number; width: number}) => {
      'worklet'
      tabLayouts.modify(layouts => {
        layouts[index] = layout
        return layouts
      })
    },
    [tabLayouts],
  )
  const onContentLayout = useCallback(
    (index: number, width: number) => {
      'worklet'
      contentLayouts.modify(layouts => {
        layouts[index] = {width}
        return layouts
      })
    },
    [contentLayouts],
  )

  const indicatorStyle = useAnimatedStyle(() => {
    const tabsValue = tabLayouts.get()
    const contentsValue = contentLayouts.get()
    const totalWidth = contentSize.get()
    if (
      totalWidth === 0 ||
      tabsValue.length !== tabs.length ||
      contentsValue.length !== tabs.length
    ) {
      return {opacity: 0}
    }

    const indices = tabsValue.map((_, index) => index)
    return {
      opacity: 1,
      transform: [
        {
          translateX: interpolate(
            dragProgress.get(),
            indices,
            tabsValue.map(layout =>
              Math.round(layout.x + layout.width / 2 - totalWidth / 2),
            ),
            'clamp',
          ),
        },
        {
          scaleX: interpolate(
            dragProgress.get(),
            indices,
            contentsValue.map(layout => layout.width / totalWidth),
            'clamp',
          ),
        },
      ],
    }
  })

  return (
    <View
      style={[
        a.w_full,
        a.border_b,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        selected === 'replies' && {marginBottom: -1},
      ]}>
      <DraggableScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{flexGrow: 1}}
        onLayout={event => {
          containerSize.set(event.nativeEvent.layout.width)
        }}
        accessibilityRole="tablist">
        <Animated.View
          onLayout={event => {
            contentSize.set(event.nativeEvent.layout.width)
          }}
          style={{flexDirection: 'row', flexGrow: 1}}>
          {tabs.map((tab, index) => {
            const active = selected === tab.key
            const Icon = TAB_ICONS[tab.key]
            return (
              <View
                key={tab.key}
                onLayout={(event: LayoutChangeEvent) => {
                  scheduleOnUI(onTabLayout, index, event.nativeEvent.layout)
                }}
                style={{flexGrow: 1, flexShrink: 0}}>
                <Button
                  testID={`postThreadTab-${tab.key}`}
                  label={tab.label}
                  accessibilityRole="tab"
                  accessibilityState={{selected: active}}
                  onPress={() => onSelect(tab.key)}
                  style={{alignSelf: 'stretch'}}>
                  {({hovered, pressed}) => (
                    <View
                      style={[
                        a.flex_1,
                        a.align_center,
                        a.justify_center,
                        a.rounded_sm,
                        web((hovered || pressed) && t.atoms.bg_contrast_25),
                        {height: 48, paddingHorizontal: 14},
                      ]}>
                      <View
                        onLayout={(event: LayoutChangeEvent) => {
                          scheduleOnUI(
                            onContentLayout,
                            index,
                            event.nativeEvent.layout.width,
                          )
                        }}
                        style={[
                          a.flex_row,
                          a.align_center,
                          a.gap_xs,
                          {height: 48},
                        ]}>
                        <Icon
                          size="sm"
                          style={
                            active ? t.atoms.text : t.atoms.text_contrast_medium
                          }
                          aria-hidden
                        />
                        {!tab.iconOnly && (
                          <Text
                            numberOfLines={1}
                            style={[
                              a.text_sm,
                              a.font_semi_bold,
                              active
                                ? t.atoms.text
                                : t.atoms.text_contrast_medium,
                            ]}>
                            {tab.label}
                          </Text>
                        )}
                      </View>
                    </View>
                  )}
                </Button>
              </View>
            )
          })}
          <Animated.View
            style={[
              indicatorStyle,
              a.absolute,
              a.bottom_0,
              a.left_0,
              a.right_0,
              {height: 3, backgroundColor: t.palette.primary_500},
            ]}
          />
        </Animated.View>
      </DraggableScrollView>
    </View>
  )
}

export function PostThreadTabIndicator({tab}: {tab: PostThreadTab}) {
  const {_} = useLingui()
  const t = useTheme()
  const label = {
    replies: _(msg`Replies`),
    reposts: _(msg`Reposts`),
    quotes: _(msg`Quotes`),
    likes: _(msg`Likes`),
    'also-liked': _(msg`Also liked`),
  }[tab]

  return (
    <View pointerEvents="none" style={[a.px_sm]}>
      <Text
        numberOfLines={1}
        style={[a.text_sm, a.font_semi_bold, t.atoms.text_contrast_medium]}>
        {label}
      </Text>
    </View>
  )
}
