# The app's own words for the system's permission prompts, in the Mushaf's six languages (app/native/l10n/*.lproj),
# added to the generated project as a localized InfoPlist.strings. Run from app/ios/App: ruby ../../native/add_l10n.rb
require 'xcodeproj'
require 'fileutils'
proj = Xcodeproj::Project.open('App.xcodeproj')
app = proj.targets.find { |t| t.name == 'App' }
src = File.expand_path('../../native/l10n', Dir.pwd)
dst = File.join(Dir.pwd, 'App')
grp = proj.main_group.find_subpath('App', false) || proj.main_group
vg = grp.new_variant_group('InfoPlist.strings')
Dir[File.join(src, '*.lproj')].sort.each do |d|
  lang = File.basename(d, '.lproj')
  FileUtils.mkdir_p(File.join(dst, "#{lang}.lproj"))
  FileUtils.cp(File.join(d, 'InfoPlist.strings'), File.join(dst, "#{lang}.lproj", 'InfoPlist.strings'))
  ref = vg.new_reference("#{lang}.lproj/InfoPlist.strings")
  ref.name = lang
  ref.last_known_file_type = 'text.plist.strings'
end
app.resources_build_phase.add_file_reference(vg)
proj.root_object.known_regions = (proj.root_object.known_regions + %w[ar en fr es ru ur Base]).uniq
proj.save
puts 'localizations added'
