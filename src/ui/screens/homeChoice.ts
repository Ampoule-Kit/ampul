export type HomeAction =
  | 'start'
  | 'stop'
  | 'rebuild'
  | 'config'
  | 'ports'
  | 'dotfiles'
  | 'rm'
  | 'new'
  | 'engine'
  | 'runtime-stop'
  | 'runtime-start'
  | 'quit'

export interface HomeChoice {
  action: HomeAction
  projectName?: string
}
