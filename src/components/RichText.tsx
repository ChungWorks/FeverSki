import {useMemo, useState} from 'react'
import {type StyleProp, Text as NativeText, type TextStyle} from 'react-native'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'

import {isRTLText} from '#/lib/strings/text-direction'
import {toShortUrl} from '#/lib/strings/url-helpers'
import {android, atoms as a, flatten, type TextStyleProp, useAlf} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {InlineLinkText, type LinkProps} from '#/components/Link'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {RichTextTag} from '#/components/RichTextTag'
import {Text, type TextProps} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {InlineBluemoji} from '#/features/bluemoji/InlineBluemoji'
import {isOnlyEmojiRichText} from '#/features/bluemoji/richText'
import {getBluemojiFacet} from '#/features/bluemoji/util'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

const WORD_WRAP = {wordWrap: 1}
// lifted from facet detection in `RichText` impl, _without_ `gm` flags
const URL_REGEX =
  /(^|\s|\()(?!javascript:)([a-z][a-z0-9+.-]*:\/\/[\S]+|(?:[a-z0-9]+\.)+[a-z0-9]+(:[0-9]+)?[\S]*|[a-z][a-z0-9+.-]*:[^\s()]+)/i

export type RichTextProps = TextStyleProp &
  Pick<TextProps, 'selectable' | 'onLayout' | 'onTextLayout'> & {
    value: RichTextAPI | string
    testID?: string
    numberOfLines?: number
    disableLinks?: boolean
    /** Enable emoji details on the focused native post. */
    enableEmojiDetails?: boolean
    enableTags?: boolean
    authorHandle?: string
    onLinkPress?: LinkProps['onPress']
    interactiveStyle?: StyleProp<TextStyle>
    emojiMultiplier?: number
    shouldProxyLinks?: boolean
    suffix?: React.ReactNode
    /**
     * How far below the text baseline `suffix` extends, in px.
     *
     * Android clips inline views that are translated below the measured text
     * bounds. Reserve matching room there and cancel it with a negative margin
     * so content following the text does not move. iOS allows inline attachment
     * overflow through `RNUITextView` and does not need this compensation.
     *
     * Overrides any `paddingBottom`/`marginBottom` set via `style` on Android.
     */
    suffixOffset?: number
    /**
     * DANGEROUS: Disable facet lexicon validation
     *
     * `detectFacetsWithoutResolution()` generates technically invalid facets,
     * with a handle in place of the DID. This means that RichText that uses it
     * won't be able to render links.
     *
     * Use with care - only use if you're rendering facets you're generating yourself.
     */
    disableMentionFacetValidation?: true
  }

export function RichText({
  testID,
  value,
  style,
  numberOfLines,
  disableLinks,
  enableEmojiDetails = false,
  selectable,
  enableTags = false,
  authorHandle,
  onLinkPress,
  interactiveStyle,
  emojiMultiplier = 1.85,
  onLayout,
  onTextLayout,
  shouldProxyLinks,
  suffix,
  suffixOffset = 0,
  disableMentionFacetValidation,
}: RichTextProps) {
  const {fonts} = useAlf()
  const nativeFontScale = useNativeFontScale()
  const [nativeEmojiMeasurement, setNativeEmojiMeasurement] = useState<{
    fontSize: number
    width: number
    descender: number
  }>()
  const richText = useMemo(() => {
    if (value instanceof RichTextAPI) {
      return value
    } else {
      const rt = new RichTextAPI({text: value})
      rt.detectFacetsWithoutResolution()
      return rt
    }
  }, [value])

  const {text, facets} = richText
  const emojiOnly = isOnlyEmojiRichText(richText)
  const fontSize =
    (flatten(style).fontSize ?? a.text_sm.fontSize) *
    (emojiOnly ? emojiMultiplier : 1)
  const plainStyles: StyleProp<TextStyle> = [
    style,
    emojiOnly ? {fontSize} : null,
    IS_NATIVE && isRTLText(text) ? {textAlign: 'right'} : null,
  ]
  const suffixStyles =
    suffix && suffixOffset
      ? android({paddingBottom: suffixOffset, marginBottom: -suffixOffset})
      : null
  const interactiveStyles = [plainStyles, interactiveStyle]
  const scaledFontSize = fontSize * fonts.scaleMultiplier
  const nativeEmojiFontSize = scaledFontSize * nativeFontScale
  const customEmojiSize = IS_NATIVE
    ? nativeEmojiMeasurement?.fontSize === nativeEmojiFontSize
      ? nativeEmojiMeasurement.width
      : nativeEmojiFontSize
    : scaledFontSize

  if (!facets?.length) {
    return (
      <Text
        emoji
        selectable={selectable}
        testID={testID}
        style={[plainStyles, suffixStyles]}
        numberOfLines={emojiOnly ? undefined : numberOfLines}
        onLayout={onLayout}
        onTextLayout={onTextLayout}
        dataSet={WORD_WRAP}>
        {text}
        {suffix ? ' ' : null}
        {suffix}
      </Text>
    )
  }

  const els = []
  let key = 0
  // N.B. must access segments via `richText.segments`, not via destructuring
  for (const segment of richText.segments()) {
    const link = segment.link
    const mention = segment.mention
    const tag = segment.tag
    const bluemoji = segment.facet?.features.map(getBluemojiFacet).find(Boolean)

    if (
      mention &&
      (disableMentionFacetValidation ||
        bsky.matches(app.bsky.richtext.facet.mention, mention)) &&
      !disableLinks
    ) {
      els.push(
        <ProfileHoverCard key={key} did={mention.did}>
          <InlineLinkText
            selectable={selectable}
            to={`/profile/${mention.did}`}
            style={interactiveStyles}
            // @ts-expect-error TODO
            dataSet={WORD_WRAP}
            shouldProxy={shouldProxyLinks}
            onPress={onLinkPress}>
            {segment.text}
          </InlineLinkText>
        </ProfileHoverCard>,
      )
    } else if (link && bsky.matches(app.bsky.richtext.facet.link, link)) {
      const isValidLink = URL_REGEX.test(link.uri)
      if (!isValidLink || disableLinks) {
        els.push(toShortUrl(segment.text))
      } else {
        els.push(
          <InlineLinkText
            selectable={selectable}
            key={key}
            to={link.uri}
            style={interactiveStyles}
            // @ts-expect-error TODO
            dataSet={WORD_WRAP}
            shareOnLongPress
            shouldProxy={shouldProxyLinks}
            onPress={onLinkPress}
            emoji>
            {toShortUrl(segment.text)}
          </InlineLinkText>,
        )
      }
    } else if (
      !disableLinks &&
      enableTags &&
      tag &&
      bsky.matches(app.bsky.richtext.facet.tag, tag)
    ) {
      els.push(
        <RichTextTag
          key={key}
          display={segment.text}
          tag={tag.tag}
          textStyle={interactiveStyles}
          authorHandle={authorHandle}
        />,
      )
    } else if (bluemoji) {
      els.push(
        <InlineBluemoji
          key={key}
          interactive={!IS_NATIVE || enableEmojiDetails}
          claim={bluemoji}
          fallbackText={segment.text}
          size={customEmojiSize}
          baselineOffset={
            IS_NATIVE &&
            nativeEmojiMeasurement?.fontSize === nativeEmojiFontSize
              ? nativeEmojiMeasurement.descender
              : undefined
          }
        />,
      )
    } else {
      els.push(segment.text)
    }
    key++
  }

  const content = (
    <Text
      emoji
      selectable={selectable}
      testID={testID}
      style={[plainStyles, suffixStyles]}
      numberOfLines={emojiOnly ? undefined : numberOfLines}
      onLayout={onLayout}
      onTextLayout={onTextLayout}
      dataSet={WORD_WRAP}>
      {els}
      {suffix ? ' ' : null}
      {suffix}
    </Text>
  )
  if (
    !IS_NATIVE ||
    !facets.some(facet => facet.features.some(getBluemojiFacet))
  )
    return content

  /*
   * Native emoji fonts can draw a glyph wider than its nominal font size.
   * Measuring its advance also includes the system's accessibility font scale.
   * Opacity hides color emoji, which ignore a transparent text color.
   */
  return (
    <>
      {content}
      <NativeText
        testID="nativeEmojiMeasurement"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        allowFontScaling
        numberOfLines={1}
        style={{
          position: 'absolute',
          pointerEvents: 'none',
          opacity: 0,
          width: 10000,
          fontSize: scaledFontSize,
          includeFontPadding: false,
        }}
        onTextLayout={event => {
          const line = event.nativeEvent.lines[0]
          const width = line?.width
          const descender = line?.descender
          if (!width || !Number.isFinite(width)) return
          if (!Number.isFinite(descender) || descender < 0) return
          setNativeEmojiMeasurement(previous =>
            previous?.fontSize === nativeEmojiFontSize &&
            previous.width === width &&
            previous.descender === descender
              ? previous
              : {fontSize: nativeEmojiFontSize, width, descender},
          )
        }}>
        😀
      </NativeText>
    </>
  )
}
