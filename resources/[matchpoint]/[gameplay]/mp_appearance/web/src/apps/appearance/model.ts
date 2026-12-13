import type { IconName } from '../../components/Icon';

export interface Piece {
  d: number;
  t: number;
}

export interface Overlay {
  style: number;
  opacity: number;
  color: number;
  secondColor: number;
}

export interface Appearance {
  model: string;
  headBlend: {
    shapeFirst: number;
    shapeSecond: number;
    skinFirst: number;
    skinSecond: number;
    shapeMix: number;
    skinMix: number;
  };
  faceFeatures: number[];
  overlays: Record<string, Overlay>;
  hair: { style: number; texture: number; color: number; highlight: number };
  eyeColor: number;
  components: Record<string, Piece>;
  props: Record<string, Piece>;
}

export interface Options {
  components: Record<string, number>;
  props: Record<string, number>;
  overlays: Record<string, number>;
  hairRgb: string[];
  makeupRgb: string[];
  hairStyles: number;
  eyeColors: number;
  parents: number;
}

export interface EditorState {
  appearance: Appearance;
  options: Options;
  camera: string;
  models: string[];
  firstTime: boolean;
}

export type ControlKind =
  | { type: 'body' }
  | { type: 'piece'; kind: 'components' | 'props'; id: string }
  | { type: 'hair' }
  | { type: 'overlay'; id: string; color: false | 'hair' | 'makeup' }
  | { type: 'parents'; part: 'shape' | 'skin' }
  | { type: 'features'; from: number; to: number }
  | { type: 'eyes' };

export interface Section {
  key: string;
  label: string;
  control: ControlKind;
}

export interface Category {
  key: string;
  label: string;
  camera: string;
  showcase?: string;
  rotateBack?: boolean;
  sections: Section[];
}

export interface Group {
  key: string;
  label: string;
  icon: IconName;
  items: Category[];
}

export const CAMERAS: { id: string; label: string }[] = [
  { id: 'full', label: 'Full' },
  { id: 'face', label: 'Face' },
  { id: 'upper', label: 'Upper' },
  { id: 'lower', label: 'Legs' },
  { id: 'feet', label: 'Feet' },
];

export const FACE_FEATURES = [
  'Width',
  'Height',
  'Length',
  'Bridge',
  'Tip',
  'Shift',
  'Height',
  'Depth',
  'Cheekbone height',
  'Cheekbone width',
  'Cheek fullness',
  'Eye opening',
  'Lip thickness',
  'Jaw width',
  'Jaw shape',
  'Chin height',
  'Chin length',
  'Chin width',
  'Chin cleft',
  'Neck thickness',
];

export const PARENT_NAMES = [
  'Benjamin',
  'Daniel',
  'Joshua',
  'Noah',
  'Andrew',
  'Juan',
  'Alex',
  'Isaac',
  'Evan',
  'Ethan',
  'Vincent',
  'Angel',
  'Diego',
  'Adrian',
  'Gabriel',
  'Michael',
  'Santiago',
  'Kevin',
  'Louis',
  'Samuel',
  'Anthony',
  'Hannah',
  'Audrey',
  'Jasmine',
  'Giselle',
  'Amelia',
  'Isabella',
  'Zoe',
  'Ava',
  'Camila',
  'Violet',
  'Sophia',
  'Evelyn',
  'Nicole',
  'Ashley',
  'Grace',
  'Brianna',
  'Natalie',
  'Olivia',
  'Elizabeth',
  'Charlotte',
  'Emma',
  'Claude',
  'Niko',
  'John',
  'Misty',
];

export const EYE_NAMES = [
  'Green',
  'Emerald',
  'Light blue',
  'Ocean blue',
  'Light brown',
  'Dark brown',
  'Hazel',
  'Dark gray',
  'Light gray',
  'Pink',
  'Yellow',
  'Purple',
  'Blackout',
  'Shades of gray',
  'Tequila sunrise',
  'Atomic',
  'Warp',
  'ECola',
  'Space ranger',
  'Ying yang',
  'Bullseye',
  'Lizard',
  'Dragon',
  'Extra terrestrial',
  'Goat',
  'Smiley',
  'Possessed',
  'Demon',
  'Infected',
  'Alien',
  'Undead',
  'Zombie',
];

const piece = (kind: 'components' | 'props', id: string): ControlKind => ({ type: 'piece', kind, id });
const overlay = (id: string, color: false | 'hair' | 'makeup'): ControlKind => ({ type: 'overlay', id, color });
const one = (key: string, label: string, control: ControlKind): Section[] => [{ key, label, control }];

export const GROUPS: Group[] = [
  {
    key: 'identity',
    label: 'Identity',
    icon: 'user',
    items: [
      { key: 'body', label: 'Body', camera: 'full', sections: one('body', 'Body', { type: 'body' }) },
      {
        key: 'parents',
        label: 'Parents',
        camera: 'face',
        sections: [
          { key: 'shape', label: 'Face', control: { type: 'parents', part: 'shape' } },
          { key: 'skin', label: 'Skin', control: { type: 'parents', part: 'skin' } },
        ],
      },
      {
        key: 'features',
        label: 'Face shape',
        camera: 'face',
        sections: [
          { key: 'nose', label: 'Nose', control: { type: 'features', from: 0, to: 5 } },
          { key: 'brows', label: 'Brows', control: { type: 'features', from: 6, to: 7 } },
          { key: 'cheeks', label: 'Cheeks', control: { type: 'features', from: 8, to: 10 } },
          { key: 'eyesLips', label: 'Eyes & lips', control: { type: 'features', from: 11, to: 12 } },
          { key: 'jaw', label: 'Jaw & chin', control: { type: 'features', from: 13, to: 19 } },
        ],
      },
      { key: 'eyes', label: 'Eye color', camera: 'face', sections: one('eyes', 'Eye color', { type: 'eyes' }) },
      {
        key: 'skin',
        label: 'Skin details',
        camera: 'face',
        sections: [
          { key: 'blemishes', label: 'Blemishes', control: overlay('0', false) },
          { key: 'ageing', label: 'Ageing', control: overlay('3', false) },
          { key: 'complexion', label: 'Complexion', control: overlay('6', false) },
          { key: 'sunDamage', label: 'Sun damage', control: overlay('7', false) },
          { key: 'freckles', label: 'Freckles', control: overlay('9', false) },
        ],
      },
    ],
  },
  {
    key: 'hair',
    label: 'Hair',
    icon: 'scissors',
    items: [
      { key: 'hair', label: 'Hairstyle', camera: 'face', sections: one('hair', 'Hairstyle', { type: 'hair' }) },
      {
        key: 'eyebrows',
        label: 'Eyebrows',
        camera: 'face',
        sections: one('eyebrows', 'Eyebrows', overlay('2', 'hair')),
      },
      { key: 'beard', label: 'Beard', camera: 'face', sections: one('beard', 'Beard', overlay('1', 'hair')) },
      {
        key: 'chestHair',
        label: 'Chest hair',
        camera: 'upper',
        sections: one('chestHair', 'Chest hair', overlay('10', 'hair')),
      },
      {
        key: 'makeup',
        label: 'Makeup',
        camera: 'face',
        sections: [
          { key: 'eyeMakeup', label: 'Eyes', control: overlay('4', 'makeup') },
          { key: 'blush', label: 'Blush', control: overlay('5', 'makeup') },
          { key: 'lipstick', label: 'Lipstick', control: overlay('8', 'makeup') },
        ],
      },
    ],
  },
  {
    key: 'clothing',
    label: 'Clothing',
    icon: 'shirt',
    items: [
      { key: 'tops', label: 'Top', camera: 'upper', sections: one('tops', 'Top', piece('components', '11')) },
      {
        key: 'undershirts',
        label: 'Undershirt',
        camera: 'upper',
        sections: one('undershirts', 'Undershirt', piece('components', '8')),
      },
      {
        key: 'arms',
        label: 'Arms & gloves',
        camera: 'upper',
        showcase: 'arm',
        sections: one('arms', 'Arms & gloves', piece('components', '3')),
      },
      { key: 'pants', label: 'Pants', camera: 'lower', sections: one('pants', 'Pants', piece('components', '4')) },
      {
        key: 'shoes',
        label: 'Shoes',
        camera: 'feet',
        showcase: 'feet',
        sections: one('shoes', 'Shoes', piece('components', '6')),
      },
      { key: 'armor', label: 'Vest', camera: 'upper', sections: one('armor', 'Vest', piece('components', '9')) },
      {
        key: 'bags',
        label: 'Bag',
        camera: 'upper',
        rotateBack: true,
        sections: one('bags', 'Bag', piece('components', '5')),
      },
      {
        key: 'masks',
        label: 'Mask',
        camera: 'face',
        showcase: 'head',
        sections: one('masks', 'Mask', piece('components', '1')),
      },
    ],
  },
  {
    key: 'accessories',
    label: 'Extras',
    icon: 'crown',
    items: [
      {
        key: 'hats',
        label: 'Hat',
        camera: 'face',
        showcase: 'head',
        sections: one('hats', 'Hat', piece('props', '0')),
      },
      {
        key: 'glasses',
        label: 'Glasses',
        camera: 'face',
        showcase: 'head',
        sections: one('glasses', 'Glasses', piece('props', '1')),
      },
      {
        key: 'ears',
        label: 'Earrings',
        camera: 'face',
        showcase: 'head',
        sections: one('ears', 'Earrings', piece('props', '2')),
      },
      {
        key: 'neck',
        label: 'Chains & ties',
        camera: 'upper',
        showcase: 'chest',
        sections: one('neck', 'Chains & ties', piece('components', '7')),
      },
      {
        key: 'watches',
        label: 'Watch',
        camera: 'upper',
        showcase: 'wrist',
        sections: one('watches', 'Watch', piece('props', '6')),
      },
      {
        key: 'bracelets',
        label: 'Bracelet',
        camera: 'upper',
        showcase: 'wrist',
        sections: one('bracelets', 'Bracelet', piece('props', '7')),
      },
    ],
  },
];

export const CATEGORIES: Category[] = GROUPS.flatMap((group) => group.items);
