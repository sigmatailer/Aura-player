type Props = { active?: boolean };
function icon(outline: string, filled: string) {
  return function TabIcon({ active }: Props) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill={active ? "currentColor" : "none"}
        stroke={active ? "none" : "currentColor"}
        strokeLinecap="round"
        strokeLinejoin="round"
        fillRule="evenodd"
      >
        <path d={active ? filled : outline} />
      </svg>
    );
  };
}
const house =
  "M9.8 2.4Q12 1.1 14.2 2.4L20 6Q22.2 7.4 21.7 10.3L20.4 18.6Q19.9 22 16.4 22H7.6Q4.1 22 3.6 18.6L2.3 10.3Q1.8 7.4 4 6Z";
export const NavHomeIcon = icon(
  house + "M9 18H15",
  house + "M9 17a1 1 0 0 0 0 2h6a1 1 0 0 0 0-2Z",
);
export const NavCollectionIcon = icon(
  "M2 7V6Q2 2 6 2H7Q9 2 10.5 4T15 6H18Q22 6 22 10V12M22 11H2V17Q2 22 7 22H17Q22 22 22 17V16",
  "M1 9V6Q1 1 6 1H7C11 1 11 5 15 5H18Q23 5 23 9ZM1 11H23V17Q23 23 17 23H7Q1 23 1 17Z",
);
export const NavSearchIcon = icon(
  "M6.7 3.2A9.6 9.6 0 1 1 3.1 7M18.5 18.5L22 22",
  "M19.7 18.2A10.4 10.4 0 1 0 18.2 19.7L21.3 22.8A1.06 1.06 0 0 0 22.8 21.3Z",
);
const center = "M15.2 12a3.2 3.2 0 1 1-6.4 0a3.2 3.2 0 1 1 6.4 0Z";
export const NavSettingsIcon = icon(
  "M4.6 18.5Q2.7 17.4 2.7 14.5V9.5Q2.7 6.5 5.3 5L9.4 2.6Q12 1 14.6 2.6L18.7 5Q20.3 6 21 8M21.3 12V14.5Q21.3 17.5 18.7 19L14.6 21.4Q12 23 9.4 21.4L8 20.6" +
    center,
  "M2 9Q2 6 5 4.3L9 2Q12 .2 15 2L19 4.3Q22 6 22 9V15Q22 18 19 19.7L15 22Q12 23.8 9 22L5 19.7Q2 18 2 15Z" +
    center,
);
