import {View} from 'react-native'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {DraggableScrollView} from '#/view/com/pager/DraggableScrollView'
import {atoms as a, useTheme} from '#/alf'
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
}: {
  selected: PostThreadTab
  onSelect: (tab: PostThreadTab) => void
  showAlsoLiked: boolean
}) {
  const {_} = useLingui()
  const t = useTheme()
  const tabs: Array<{key: PostThreadTab; label: string; iconOnly?: boolean}> = [
    {key: 'replies', label: _(msg`Replies`)},
    {key: 'reposts', label: _(msg`Reposts`)},
    {key: 'quotes', label: _(msg`Quotes`)},
    {key: 'likes', label: _(msg`Likes`)},
  ]
  if (showAlsoLiked) {
    tabs.push({key: 'also-liked', label: _(msg`Also liked`), iconOnly: true})
  }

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
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{flexGrow: 1}}
        accessibilityRole="tablist">
        {tabs.map(tab => {
          const active = selected === tab.key
          const Icon = TAB_ICONS[tab.key]
          return (
            <Button
              key={tab.key}
              testID={`postThreadTab-${tab.key}`}
              label={tab.label}
              accessibilityRole="tab"
              accessibilityState={{selected: active}}
              onPress={() => onSelect(tab.key)}
              style={{
                flexGrow: 1,
                flexShrink: 0,
                minWidth: tab.iconOnly ? 52 : 104,
              }}>
              {({hovered, pressed}) => (
                <View
                  style={[
                    a.flex_1,
                    a.align_center,
                    a.justify_center,
                    a.rounded_sm,
                    (hovered || pressed) && t.atoms.bg_contrast_25,
                    {height: 48, paddingHorizontal: 14},
                  ]}>
                  <View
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
                          active ? t.atoms.text : t.atoms.text_contrast_medium,
                        ]}>
                        {tab.label}
                      </Text>
                    )}
                    {active && (
                      <View
                        style={[
                          a.absolute,
                          a.bottom_0,
                          a.left_0,
                          a.right_0,
                          {height: 3, backgroundColor: t.palette.primary_500},
                        ]}
                      />
                    )}
                  </View>
                </View>
              )}
            </Button>
          )
        })}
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
