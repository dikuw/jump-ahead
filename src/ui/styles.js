import { StyleSheet } from 'react-native';

export const colors = {
  background: '#141311',
  text: '#F3EFE6',
  muted: '#A39B8E',
  button: '#2A3A32',
  buttonPressed: '#3D5248',
  selected: '#3E5C4C',
  line: '#3A342C',
  overlay: '#0C0B0A',
  warn: '#E2C27A',
};

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 20,
  },
  grow: {
    flex: 1,
    justifyContent: 'center',
    gap: 16,
  },
  title: {
    color: colors.text,
    fontSize: 36,
    fontWeight: '700',
    marginBottom: 12,
  },
  titleCompact: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '700',
  },
  body: {
    color: colors.text,
    fontSize: 22,
    lineHeight: 32,
  },
  result: {
    color: colors.warn,
    fontSize: 18,
    lineHeight: 26,
    marginBottom: 16,
  },
  muted: {
    color: colors.muted,
    fontSize: 16,
    lineHeight: 22,
  },
  label: {
    color: colors.muted,
    fontSize: 15,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  clock: {
    color: colors.text,
    fontSize: 28,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
  topBar: {
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  torchRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    paddingTop: 8,
    paddingBottom: 10,
  },
  flameSlot: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  torchMain: {
    flex: 1,
    gap: 6,
    paddingBottom: 4,
  },
  fuelTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2A261F',
    overflow: 'hidden',
  },
  fuelFill: {
    height: 10,
    borderRadius: 5,
  },
  torchTime: {
    color: colors.muted,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  artBleed: {
    marginHorizontal: -20,
  },
  banner: {
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: -20,
  },
  bannerRow: {
    flexDirection: 'row',
  },
  bannerSprite: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
  },
  room: {
    width: 68,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  roomCurrent: {
    borderColor: colors.warn,
  },
  roomDim: {
    opacity: 0.35,
  },
  unknown: {
    position: 'absolute',
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingBottom: 8,
    paddingHorizontal: 20,
  },
  heroFigure: {
    alignItems: 'center',
  },
  wounded: {
    color: '#E15B5B',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: -6,
  },
  risky: {
    color: colors.warn,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  credit: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dev: {
    gap: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 24,
    paddingRight: 12,
    gap: 16,
  },
  choices: {
    gap: 12,
    marginTop: 8,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLarge: {
    minHeight: 72,
  },
  buttonSelected: {
    backgroundColor: colors.selected,
  },
  buttonText: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  buttonTextLarge: {
    fontSize: 22,
  },
  wrap: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  wrapText: {
    color: colors.muted,
    fontSize: 15,
  },
  note: {
    color: colors.warn,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 4,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 20,
  },
  footer: {
    paddingBottom: 8,
    gap: 8,
  },
  summary: {
    gap: 6,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowText: {
    color: colors.text,
    fontSize: 15,
    flexShrink: 1,
  },
  feedback: {
    gap: 8,
    marginTop: 8,
  },
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
    color: colors.text,
    fontSize: 17,
    textAlignVertical: 'top',
  },
  warn: {
    color: colors.warn,
    fontSize: 16,
    lineHeight: 22,
  },
  actions: {
    gap: 12,
    paddingTop: 8,
  },
});
