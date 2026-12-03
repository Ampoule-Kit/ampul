import { Box, Text } from 'ink'
import { useListHeight } from '../../components/useListHeight.ts'
import { visibleWindow } from '../../components/visibleWindow.ts'
import { colors, symbols, type ThemeColor } from '../../theme.ts'

export interface TableColumn {
  title: string
  width: number
}

export interface TableCell {
  text: string
  color?: ThemeColor | undefined
}

export interface TableRow {
  key: string
  cells: (TableCell | string)[]
}

// Rows the screen keeps for its header, details and footer, so a list fits the terminal.
const reservedRows = 20
const mostRows = 30

function cellOf(cell: TableCell | string): TableCell {
  return typeof cell === 'string' ? { text: cell } : cell
}

export function Table({
  columns,
  rows,
  focusedIndex,
  empty,
}: {
  columns: TableColumn[]
  rows: TableRow[]
  focusedIndex: number
  empty: string
}) {
  const height = useListHeight(reservedRows, mostRows)
  const window = visibleWindow(rows.length, focusedIndex, height)
  if (rows.length === 0) {
    return (
      <Box marginTop={1}>
        <Text color={colors.muted}>{empty}</Text>
      </Box>
    )
  }
  return (
    <Box flexDirection="column" marginTop={1}>
      <Box>
        <Text>{'  '}</Text>
        {columns.map((column) => (
          <Box key={column.title} width={column.width}>
            <Text bold>{column.title}</Text>
          </Box>
        ))}
      </Box>
      {window.hasAbove && <Text color={colors.muted}> {symbols.ellipsis}</Text>}
      {rows.slice(window.start, window.end).map((row, offset) => {
        const isFocused = window.start + offset === focusedIndex
        return (
          <Box key={row.key}>
            <Text color={colors.accent}>{isFocused ? symbols.pointer : ' '} </Text>
            {row.cells.map((rawCell, column) => {
              const cell = cellOf(rawCell)
              const width = columns[column]?.width ?? 10
              const color = column === 0 && isFocused ? colors.accent : cell.color
              return (
                <Box key={columns[column]?.title ?? column} width={width} paddingRight={1}>
                  <Text
                    bold={column === 0 && isFocused}
                    wrap="truncate-end"
                    {...(color ? { color } : {})}
                  >
                    {cell.text}
                  </Text>
                </Box>
              )
            })}
          </Box>
        )
      })}
      {window.hasBelow && <Text color={colors.muted}> {symbols.ellipsis}</Text>}
    </Box>
  )
}
