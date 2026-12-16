// Official pages that can be very large. Only these are read one at a time and may
// exceed the ordinary 6 MB limit. Statute directories (chapter and act lists) are
// small and must not wait behind a long act's full text.
export const largeLegalText=path=>/^\/agencies\/JCAR\/EntirePart$/i.test(path)||
  /^\/Legislation\/PublicActs\/PrinterFriendly\/\d+-\d+$/i.test(path)||
  /^\/Legislation\/ILCS\/(?:details|Articles|fulltext)$/i.test(path)||
  /^\/Documents\/Legislation\/PublicActs\/\d+\/\d+-\d+\.html?$/i.test(path);
