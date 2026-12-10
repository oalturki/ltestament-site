# The bells' own sounds (app/native/sounds): a silent one (the bell's buttons without a sound, for the mosque) and a
# short soft tone (the owner, Dec 10 2026) — copied into the app and added to its resources, where AlarmKit finds them
# by name. Run from app/ios/App: ruby ../../native/add_sounds.rb
require 'xcodeproj'
require 'fileutils'
proj = Xcodeproj::Project.open('App.xcodeproj')
app = proj.targets.find { |t| t.name == 'App' }
grp = proj.main_group.find_subpath('App', false) || proj.main_group
src = File.expand_path('../../native/sounds', Dir.pwd)
Dir[File.join(src, '*.wav')].sort.each do |f|
  FileUtils.cp(f, File.join(Dir.pwd, 'App', File.basename(f)))
  ref = grp.new_reference(File.basename(f))
  app.resources_build_phase.add_file_reference(ref)
end
proj.save
puts 'sounds added'
