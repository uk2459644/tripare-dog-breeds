import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  BreedList: undefined;
  BreedDetail: { id: string; name: string };
};

export type BreedListProps = NativeStackScreenProps<RootStackParamList, 'BreedList'>;
export type BreedDetailProps = NativeStackScreenProps<RootStackParamList, 'BreedDetail'>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
